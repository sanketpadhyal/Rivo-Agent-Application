package com.rivoagent.v4

import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.AutomaticGainControl
import android.media.audiofx.NoiseSuppressor
import android.util.Log
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.ArrayDeque
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.sqrt

private const val VAD_TAG = "RivoAudioVad"
private const val VAD_SAMPLE_RATE = 16000
private const val VAD_FRAME_SAMPLES = 480
private const val VAD_FRAME_BYTES = VAD_FRAME_SAMPLES * 2
private const val VAD_PRE_ROLL_FRAMES = 12
private const val VAD_CALIBRATION_FRAMES = 8
private const val VAD_TRIGGER_FRAMES = 2
private const val VAD_SILENCE_END_FRAMES = 28
private const val VAD_MIN_SPEECH_FRAMES = 8
private const val VAD_MAX_UTTERANCE_FRAMES = 800
private const val MANUAL_MAX_BYTES = VAD_SAMPLE_RATE * 2 * 60

class RivoAudioVadModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "RivoAudioVad"

  private val running = AtomicBoolean(false)
  private val paused = AtomicBoolean(false)
  private val manualMode = AtomicBoolean(false)
  private val manualCapturing = AtomicBoolean(false)
  private val resetRequested = AtomicBoolean(false)
  private val fileSerial = AtomicInteger(0)
  private val lock = Any()
  private val manualLock = Any()
  private val manualOut = ByteArrayOutputStream(VAD_SAMPLE_RATE * 2 * 8)

  @Volatile private var manualStartMs = 0L
  @Volatile private var workerThread: Thread? = null
  @Volatile private var audioRecord: AudioRecord? = null
  private var echoCanceler: AcousticEchoCanceler? = null
  private var noiseSuppressor: NoiseSuppressor? = null
  private var agc: AutomaticGainControl? = null

  private fun hasMicPermission(): Boolean {
    return ContextCompat.checkSelfPermission(
      reactContext,
      Manifest.permission.RECORD_AUDIO
    ) == PackageManager.PERMISSION_GRANTED
  }

  private fun emit(event: String, params: com.facebook.react.bridge.WritableMap) {
    if (!reactContext.hasActiveReactInstance()) return
    reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit(event, params)
  }

  private fun createAudioRecord(): AudioRecord? {
    val minBuf = AudioRecord.getMinBufferSize(
      VAD_SAMPLE_RATE,
      AudioFormat.CHANNEL_IN_MONO,
      AudioFormat.ENCODING_PCM_16BIT
    )
    if (minBuf <= 0) return null
    val bufferSize = maxOf(minBuf * 2, VAD_FRAME_BYTES * 16)
    val sources = intArrayOf(
      MediaRecorder.AudioSource.VOICE_RECOGNITION,
      MediaRecorder.AudioSource.MIC,
      MediaRecorder.AudioSource.VOICE_COMMUNICATION
    )
    for (src in sources) {
      try {
        val record = AudioRecord(
          src,
          VAD_SAMPLE_RATE,
          AudioFormat.CHANNEL_IN_MONO,
          AudioFormat.ENCODING_PCM_16BIT,
          bufferSize
        )
        if (record.state == AudioRecord.STATE_INITIALIZED) {
          Log.d(VAD_TAG, "AudioRecord initialized source=$src bufferSize=$bufferSize")
          attachAudioEffects(record.audioSessionId)
          return record
        }
        record.release()
      } catch (e: SecurityException) {
        Log.w(VAD_TAG, "AudioRecord SecurityException source=$src: ${e.message}")
        return null
      } catch (e: Exception) {
        Log.w(VAD_TAG, "AudioRecord init failed source=$src: ${e.message}")
      }
    }
    return null
  }

  private fun attachAudioEffects(sessionId: Int) {
    releaseAudioEffects()
    try {
      if (AcousticEchoCanceler.isAvailable()) {
        echoCanceler = AcousticEchoCanceler.create(sessionId)?.apply { enabled = true }
      }
    } catch (_: Exception) {
    }
    try {
      if (NoiseSuppressor.isAvailable()) {
        noiseSuppressor = NoiseSuppressor.create(sessionId)?.apply { enabled = true }
      }
    } catch (_: Exception) {
    }
    try {
      if (AutomaticGainControl.isAvailable()) {
        agc = AutomaticGainControl.create(sessionId)?.apply { enabled = true }
      }
    } catch (_: Exception) {
    }
  }

  private fun releaseAudioEffects() {
    try {
      echoCanceler?.release()
    } catch (_: Exception) {
    }
    echoCanceler = null
    try {
      noiseSuppressor?.release()
    } catch (_: Exception) {
    }
    noiseSuppressor = null
    try {
      agc?.release()
    } catch (_: Exception) {
    }
    agc = null
  }

  private fun ensureCaptureRunning(startPaused: Boolean): Boolean {
    if (!hasMicPermission()) return false
    if (running.get()) {
      paused.set(startPaused)
      resetRequested.set(true)
      return true
    }
    val record = createAudioRecord() ?: return false
    synchronized(lock) {
      audioRecord = record
    }
    paused.set(startPaused)
    resetRequested.set(true)
    running.set(true)
    val thread = Thread({
      try {
        runCaptureLoop(record)
      } finally {
        synchronized(lock) {
          if (audioRecord === record) {
            audioRecord = null
          }
        }
        try {
          record.stop()
        } catch (_: Exception) {
        }
        try {
          record.release()
        } catch (_: Exception) {
        }
        releaseAudioEffects()
        running.set(false)
        manualCapturing.set(false)
      }
    }, "RivoAudioVadThread")
    workerThread = thread
    thread.start()
    return true
  }

  private fun stopAndReleaseInternal() {
    running.set(false)
    paused.set(false)
    manualCapturing.set(false)
    manualMode.set(false)
    synchronized(manualLock) {
      manualOut.reset()
    }
    val t = workerThread
    workerThread = null
    val rec: AudioRecord?
    synchronized(lock) {
      rec = audioRecord
      audioRecord = null
    }
    try {
      rec?.stop()
    } catch (_: Exception) {
    }
    try {
      if (t != null && t !== Thread.currentThread()) {
        t.interrupt()
        t.join(450L)
      }
    } catch (_: Exception) {
    }
    try {
      rec?.release()
    } catch (_: Exception) {
    }
    releaseAudioEffects()
  }

  private fun normalizePcm(pcmData: ByteArray): ByteArray {
    if (pcmData.size < 4) return pcmData
    val shortCount = pcmData.size / 2
    val shorts = ShortArray(shortCount)
    ByteBuffer.wrap(pcmData).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(shorts)
    var maxAbs = 0
    for (i in 0 until shortCount) {
      val v = kotlin.math.abs(shorts[i].toInt())
      if (v > maxAbs) maxAbs = v
    }
    Log.d(VAD_TAG, "Captured PCM samples=$shortCount maxPeak=$maxAbs")
    if (maxAbs < 150 || maxAbs >= 22000) return pcmData
    val gain = minOf(10.0, 18000.0 / maxAbs.toDouble())
    if (gain <= 1.15) return pcmData
    for (i in 0 until shortCount) {
      shorts[i] = (shorts[i] * gain).toInt().coerceIn(-32767, 32767).toShort()
    }
    val out = ByteArray(shortCount * 2)
    ByteBuffer.wrap(out).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().put(shorts)
    return out
  }

  private fun writeWavFile(rawPcmData: ByteArray, file: File): Boolean {
    return try {
      val pcmData = normalizePcm(rawPcmData)
      val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN).apply {
        put("RIFF".toByteArray(Charsets.US_ASCII))
        putInt(36 + pcmData.size)
        put("WAVE".toByteArray(Charsets.US_ASCII))
        put("fmt ".toByteArray(Charsets.US_ASCII))
        putInt(16)
        putShort(1)
        putShort(1)
        putInt(VAD_SAMPLE_RATE)
        putInt(VAD_SAMPLE_RATE * 2)
        putShort(2)
        putShort(16)
        put("data".toByteArray(Charsets.US_ASCII))
        putInt(pcmData.size)
      }.array()
      FileOutputStream(file).use { out ->
        out.write(header)
        out.write(pcmData)
        out.flush()
      }
      true
    } catch (e: Exception) {
      Log.w(VAD_TAG, "writeWavFile failed: ${e.message}")
      false
    }
  }

  private fun runCaptureLoop(record: AudioRecord) {
    val frame = ShortArray(VAD_FRAME_SAMPLES)
    val preRoll = ArrayDeque<ByteArray>(VAD_PRE_ROLL_FRAMES + 1)
    val utteranceOut = ByteArrayOutputStream(VAD_SAMPLE_RATE * 2 * 6)
    var noiseFloor = 0.012
    var calibrationCount = 0
    var calibrationSum = 0.0
    var inSpeech = false
    var triggerFrames = 0
    var silenceFrames = 0
    var voicedFrames = 0
    var totalFrames = 0
    var lastRmsEmitMs = 0L

    try {
      record.startRecording()
      Log.d(VAD_TAG, "Capture loop started (zero system beep, manualMode=${manualMode.get()})")
    } catch (e: Exception) {
      Log.w(VAD_TAG, "startRecording failed: ${e.message}")
      emit("rivoVadError", Arguments.createMap().apply { putString("message", e.message ?: "Unable to start microphone") })
      return
    }

    while (running.get() && !Thread.currentThread().isInterrupted) {
      val read = try {
        record.read(frame, 0, VAD_FRAME_SAMPLES)
      } catch (_: Exception) {
        break
      }
      if (read < 0) {
        Log.w(VAD_TAG, "AudioRecord read error=$read")
        break
      }
      if (read == 0) continue

      if (resetRequested.compareAndSet(true, false)) {
        preRoll.clear()
        utteranceOut.reset()
        inSpeech = false
        triggerFrames = 0
        silenceFrames = 0
        voicedFrames = 0
        totalFrames = 0
      }

      if (manualMode.get()) {
        if (!manualCapturing.get()) {
          continue
        }
        var sumSq = 0.0
        for (i in 0 until read) {
          val sample = frame[i].toDouble() / 32768.0
          sumSq += sample * sample
        }
        val rms = sqrt(sumSq / read)
        val now = System.currentTimeMillis()
        if (now - lastRmsEmitMs >= 50L) {
          lastRmsEmitMs = now
          val level = ((rms - 0.0015) / 0.045).coerceIn(0.14, 1.0)
          emit("rivoVoiceRms", Arguments.createMap().apply { putDouble("rms", level) })
        }
        val pcmBytes = ByteArray(read * 2)
        ByteBuffer.wrap(pcmBytes).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().put(frame, 0, read)
        synchronized(manualLock) {
          if (manualCapturing.get() && manualOut.size() < MANUAL_MAX_BYTES) {
            manualOut.write(pcmBytes)
          }
        }
        continue
      }

      if (paused.get()) {
        if (inSpeech) {
          utteranceOut.reset()
          preRoll.clear()
          inSpeech = false
          triggerFrames = 0
          silenceFrames = 0
          voicedFrames = 0
          totalFrames = 0
        }
        continue
      }

      var sumSq = 0.0
      for (i in 0 until read) {
        val sample = frame[i].toDouble() / 32768.0
        sumSq += sample * sample
      }
      val rms = sqrt(sumSq / read)

      val now = System.currentTimeMillis()
      if (now - lastRmsEmitMs >= 55L) {
        lastRmsEmitMs = now
        val level = ((rms - 0.0015) / 0.045).coerceIn(0.12, 1.0)
        emit("rivoVoiceRms", Arguments.createMap().apply { putDouble("rms", level) })
      }

      val pcmBytes = ByteArray(read * 2)
      ByteBuffer.wrap(pcmBytes).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().put(frame, 0, read)

      if (calibrationCount < VAD_CALIBRATION_FRAMES) {
        calibrationCount += 1
        calibrationSum += rms
        if (calibrationCount == VAD_CALIBRATION_FRAMES) {
          noiseFloor = (calibrationSum / VAD_CALIBRATION_FRAMES).coerceIn(0.003, 0.05)
        }
        preRoll.addLast(pcmBytes)
        if (preRoll.size > VAD_PRE_ROLL_FRAMES) preRoll.removeFirst()
        continue
      }

      val threshold = maxOf(noiseFloor * 2.4, 0.015)
      val isVoice = rms >= threshold

      if (!inSpeech) {
        preRoll.addLast(pcmBytes)
        if (preRoll.size > VAD_PRE_ROLL_FRAMES) preRoll.removeFirst()
        if (isVoice) {
          triggerFrames += 1
          if (triggerFrames >= VAD_TRIGGER_FRAMES) {
            inSpeech = true
            silenceFrames = 0
            voicedFrames = triggerFrames
            totalFrames = 0
            utteranceOut.reset()
            for (chunk in preRoll) {
              utteranceOut.write(chunk)
              totalFrames += 1
            }
            preRoll.clear()
            emit("rivoVadSpeechStart", Arguments.createMap().apply { putBoolean("active", true) })
          }
        } else {
          triggerFrames = 0
          noiseFloor = (noiseFloor * 0.96 + rms * 0.04).coerceIn(0.003, 0.05)
        }
      } else {
        utteranceOut.write(pcmBytes)
        totalFrames += 1
        if (isVoice) {
          voicedFrames += 1
          silenceFrames = 0
        } else {
          silenceFrames += 1
        }

        if (silenceFrames >= VAD_SILENCE_END_FRAMES || totalFrames >= VAD_MAX_UTTERANCE_FRAMES) {
          val capturedVoiced = voicedFrames
          val pcmData = utteranceOut.toByteArray()
          val durationMs = (pcmData.size / 2) * 1000L / VAD_SAMPLE_RATE
          utteranceOut.reset()
          preRoll.clear()
          inSpeech = false
          triggerFrames = 0
          silenceFrames = 0
          voicedFrames = 0
          totalFrames = 0

          if (capturedVoiced >= VAD_MIN_SPEECH_FRAMES && durationMs >= 300L) {
            val outFile = File(reactContext.cacheDir, "rivo_vad_${fileSerial.incrementAndGet()}.wav")
            if (writeWavFile(pcmData, outFile)) {
              paused.set(true)
              Log.d(VAD_TAG, "Utterance captured path=${outFile.name} durationMs=$durationMs voicedFrames=$capturedVoiced")
              emit(
                "rivoVadUtterance",
                Arguments.createMap().apply {
                  putString("path", outFile.absolutePath)
                  putDouble("durationMs", durationMs.toDouble())
                }
              )
            }
          }
        }
      }
    }
  }

  @ReactMethod
  fun prepareManual(promise: Promise) {
    if (!hasMicPermission()) {
      promise.reject("PERMISSION_DENIED", "Microphone permission is required.")
      return
    }
    manualMode.set(true)
    manualCapturing.set(false)
    synchronized(manualLock) {
      manualOut.reset()
    }
    if (ensureCaptureRunning(startPaused = true)) {
      promise.resolve(true)
    } else {
      promise.reject("MIC_UNAVAILABLE", "Unable to initialize AudioRecord microphone.")
    }
  }

  @ReactMethod
  fun beginManualCapture(promise: Promise) {
    if (!hasMicPermission()) {
      promise.reject("PERMISSION_DENIED", "Microphone permission is required.")
      return
    }
    manualMode.set(true)
    synchronized(manualLock) {
      manualOut.reset()
    }
    manualStartMs = System.currentTimeMillis()
    manualCapturing.set(true)
    if (ensureCaptureRunning(startPaused = false)) {
      Log.d(VAD_TAG, "Hold-to-speak capture started")
      promise.resolve(true)
    } else {
      manualCapturing.set(false)
      promise.reject("MIC_UNAVAILABLE", "Unable to initialize AudioRecord microphone.")
    }
  }

  @ReactMethod
  fun endManualCapture(promise: Promise) {
    manualCapturing.set(false)
    val pcmData: ByteArray
    synchronized(manualLock) {
      pcmData = manualOut.toByteArray()
      manualOut.reset()
    }
    val durationMs = if (pcmData.isNotEmpty()) {
      (pcmData.size / 2) * 1000L / VAD_SAMPLE_RATE
    } else {
      0L
    }
    if (durationMs < 200L || pcmData.isEmpty()) {
      Log.d(VAD_TAG, "Hold-to-speak too short durationMs=$durationMs")
      promise.resolve(Arguments.createMap().apply {
        putString("path", "")
        putDouble("durationMs", durationMs.toDouble())
      })
      return
    }
    val outFile = File(reactContext.cacheDir, "rivo_hold_${fileSerial.incrementAndGet()}.wav")
    if (writeWavFile(pcmData, outFile)) {
      Log.d(VAD_TAG, "Hold-to-speak saved path=${outFile.name} durationMs=$durationMs bytes=${pcmData.size}")
      promise.resolve(Arguments.createMap().apply {
        putString("path", outFile.absolutePath)
        putDouble("durationMs", durationMs.toDouble())
      })
    } else {
      promise.resolve(Arguments.createMap().apply {
        putString("path", "")
        putDouble("durationMs", 0.0)
      })
    }
  }

  @ReactMethod
  fun cancelManualCapture(promise: Promise) {
    manualCapturing.set(false)
    synchronized(manualLock) {
      manualOut.reset()
    }
    promise.resolve(true)
  }

  @ReactMethod
  fun start(promise: Promise) {
    if (!hasMicPermission()) {
      promise.reject("PERMISSION_DENIED", "Microphone permission is required.")
      return
    }
    manualMode.set(false)
    manualCapturing.set(false)
    if (ensureCaptureRunning(startPaused = false)) {
      promise.resolve(true)
    } else {
      promise.reject("MIC_UNAVAILABLE", "Unable to initialize AudioRecord microphone.")
    }
  }

  @ReactMethod
  fun pause(promise: Promise) {
    paused.set(true)
    manualCapturing.set(false)
    resetRequested.set(true)
    promise.resolve(true)
  }

  @ReactMethod
  fun resume(promise: Promise) {
    if (!running.get()) {
      start(promise)
      return
    }
    resetRequested.set(true)
    paused.set(false)
    promise.resolve(true)
  }

  @ReactMethod
  fun stop(promise: Promise) {
    stopAndReleaseInternal()
    promise.resolve(true)
  }

  @ReactMethod
  fun deleteFile(path: String, promise: Promise) {
    try {
      val file = File(path)
      if (file.exists() && file.parentFile?.absolutePath == reactContext.cacheDir.absolutePath) {
        file.delete()
      }
    } catch (_: Exception) {
    }
    promise.resolve(true)
  }

  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Int) {}

  override fun invalidate() {
    stopAndReleaseInternal()
    super.invalidate()
  }
}
