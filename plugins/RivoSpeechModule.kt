package com.rivoagent.v4

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.SystemClock
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import java.io.File
import java.nio.LongBuffer
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.abs
import kotlin.math.min

class RivoSpeechModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val worker = Executors.newSingleThreadExecutor()
  private val requestId = AtomicInteger()
  private val playbackLock = Any()
  private var playback: AudioTrack? = null
  private val sampleRate = 24000

  override fun getName() = "RivoSpeech"

  @ReactMethod
  fun playVeena(coarse: ReadableArray, middle: ReadableArray, fine: ReadableArray, serial: Int, promise: Promise) {
    val id = cancelPlayback()
    try {
      val codes = listOf(coarse, middle, fine).map { values ->
        LongArray(values.size()) { values.getInt(it).toLong() }
      }
      worker.execute {
        var started = false
        try {
          if (id == requestId.get()) {
            val pcm = decode(codes)
            if (id == requestId.get()) {
              play(pcm, id) {
                started = true
                emitPlayback(serial, true)
              }
            }
          }
          promise.resolve(null)
        } catch (error: Exception) {
          if (id == requestId.get()) promise.reject("VEENA_PLAYBACK_FAILED", "Could not play the Veena voice.", error)
          else promise.resolve(null)
        } catch (error: LinkageError) {
          promise.reject("VEENA_RUNTIME_UNAVAILABLE", "The Veena audio runtime could not load.", error)
        } finally {
          if (started) emitPlayback(serial, false)
        }
      }
    } catch (error: Exception) {
      promise.reject("VEENA_PLAYBACK_FAILED", "Could not start Veena playback.", error)
    }
  }

  private fun decode(codes: List<LongArray>): ShortArray {
    require(codes[0].isNotEmpty() && codes[1].size == codes[0].size * 2 && codes[2].size == codes[0].size * 4)
    val decoder = File(context.filesDir, "models/veena-snac-24khz.onnx")
    require(decoder.isFile)
    val env = OrtEnvironment.getEnvironment()
    return OrtSession.SessionOptions().use { options ->
      options.setIntraOpNumThreads(2)
      env.createSession(decoder.absolutePath, options).use { session ->
        val inputs = mutableMapOf<String, OnnxTensor>()
        try {
          codes.forEachIndexed { index, values ->
            inputs["audio_codes.$index"] = OnnxTensor.createTensor(
              env, LongBuffer.wrap(values), longArrayOf(1, values.size.toLong())
            )
          }
          session.run(inputs).use { result ->
            val audio = (result[0] as OnnxTensor).floatBuffer
            val samples = FloatArray(audio.remaining())
            audio.get(samples)
            val peak = samples.maxOf { if (it.isFinite()) abs(it) else 0f }
            val gain = if (peak > 0.95f) 0.95f / peak else 1f
            val fade = sampleRate / 200
            ShortArray(samples.size) { index ->
              val sample = samples[index].takeIf { it.isFinite() } ?: 0f
              val envelope = min(1f, min(index, samples.lastIndex - index).toFloat() / fade)
              (sample * gain * envelope * 32767f).toInt().toShort()
            }
          }
        } finally {
          inputs.values.forEach(OnnxTensor::close)
        }
      }
    }
  }

  private fun play(pcm: ShortArray, id: Int, onStart: () -> Unit) {
    require(pcm.isNotEmpty())
    val track = AudioTrack.Builder()
      .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
      .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT)
        .setSampleRate(sampleRate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
      .setTransferMode(AudioTrack.MODE_STATIC)
      .setBufferSizeInBytes(pcm.size * Short.SIZE_BYTES)
      .build()
    try {
      check(track.write(pcm, 0, pcm.size, AudioTrack.WRITE_BLOCKING) == pcm.size)
      synchronized(playbackLock) {
        if (id != requestId.get()) return
        playback = track
        track.play()
      }
      onStart()
      val deadline = SystemClock.elapsedRealtime() + pcm.size * 1000L / sampleRate + 2000L
      while (id == requestId.get() && track.playbackHeadPosition < pcm.size &&
        SystemClock.elapsedRealtime() < deadline) {
        Thread.sleep(35)
      }
    } finally {
      synchronized(playbackLock) {
        if (playback === track) playback = null
        track.release()
      }
    }
  }

  private fun emitPlayback(serial: Int, playing: Boolean) {
    if (!context.hasActiveReactInstance()) return
    val data = Arguments.createMap()
    data.putInt("serial", serial)
    data.putBoolean("playing", playing)
    context.emitDeviceEvent("RivoSpeechPlayback", data)
  }

  private fun cancelPlayback(): Int = synchronized(playbackLock) {
    val id = requestId.incrementAndGet()
    playback?.pause()
    id
  }

  @ReactMethod
  fun stop() {
    cancelPlayback()
  }

  override fun invalidate() {
    cancelPlayback()
    worker.shutdown()
    super.invalidate()
  }
}
