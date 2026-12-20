package com.rivoagent.v4

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.sun.jna.Library
import com.sun.jna.Native
import com.sun.jna.Pointer
import com.sun.jna.ptr.IntByReference
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicInteger

private interface KokoroEngine : Library {
  fun crispasr_session_open_explicit(path: String, backend: String, threads: Int): Pointer?
  fun crispasr_session_set_voice(session: Pointer, path: String, transcript: String?): Int
  fun crispasr_session_synthesize(session: Pointer, text: String, sampleCount: IntByReference): Pointer?
  fun crispasr_pcm_free(pcm: Pointer)
  fun crispasr_session_close(session: Pointer)
}

class RivoSpeechModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val worker = Executors.newSingleThreadExecutor()
  private val requestId = AtomicInteger()
  private val playbackLock = Any()
  private var playback: AudioTrack? = null
  private val deviceVoices = RivoDeviceVoices(context) { serial, playing -> emitPlayback(serial, playing) }

  override fun getName() = "RivoSpeech"

  @ReactMethod
  fun speak(text: String, promise: Promise) = startSpeech(text, null, promise)

  @ReactMethod
  fun speakWithStatus(text: String, serial: Int, promise: Promise) = startSpeech(text, serial, promise)

  @ReactMethod
  fun getDeviceVoices(promise: Promise) = deviceVoices.availability(promise)

  @ReactMethod
  fun installDeviceVoices(promise: Promise) = deviceVoices.install(promise)

  @ReactMethod
  fun speakDeviceVoice(text: String, mixed: Boolean, serial: Int, promise: Promise) {
    val id = cancelPlayback()
    deviceVoices.speak(text, mixed, serial, { id == requestId.get() }, promise)
  }

  private fun emitPlayback(serial: Int?, playing: Boolean) {
    if (serial == null || !context.hasActiveReactInstance()) return
    val data = Arguments.createMap()
    data.putInt("serial", serial)
    data.putBoolean("playing", playing)
    context.emitDeviceEvent("RivoSpeechPlayback", data)
  }

  private fun startSpeech(text: String, serial: Int?, promise: Promise) {
    if ("arm64-v8a" !in Build.SUPPORTED_ABIS) {
      promise.reject("UNSUPPORTED_VOICE_DEVICE", "Kokoro playback requires an ARM64 Android device.")
      return
    }
    val model = File(context.filesDir, "models/kokoro-82m-q8_0.gguf")
    if (!model.isFile) {
      promise.reject("VOICE_MODEL_MISSING", "Download Kokoro US English in Models → Voice to read replies aloud.")
      return
    }
    val id = cancelPlayback()
    try {
      worker.execute {
        try {
          if (id == requestId.get()) synthesize(model, text, id, serial)
          promise.resolve(null)
        } catch (error: Exception) {
          if (id == requestId.get()) promise.reject("VOICE_PLAYBACK_FAILED", "Could not play the Kokoro voice.", error)
          else promise.resolve(null)
        } catch (error: LinkageError) {
          if (id == requestId.get()) promise.reject("VOICE_RUNTIME_UNAVAILABLE", "The Kokoro runtime could not load.", error)
          else promise.resolve(null)
        }
      }
    } catch (error: RejectedExecutionException) {
      promise.reject("VOICE_RUNTIME_UNAVAILABLE", "The Kokoro runtime is unavailable.", error)
    }
  }

  private fun synthesize(model: File, text: String, id: Int, serial: Int?) {
    val engine = Native.load("crispasr", KokoroEngine::class.java)
    val session = engine.crispasr_session_open_explicit(model.absolutePath, "kokoro", 2)
      ?: error("Could not open Kokoro model")
    try {
      val filename = "kokoro-voice-af_heart.gguf"
      val voiceFile = File(context.cacheDir, filename)
      if (!voiceFile.isFile || voiceFile.length() != 522784L) {
        context.assets.open(filename).use { input ->
          voiceFile.outputStream().use { output -> input.copyTo(output) }
        }
      }
      check(engine.crispasr_session_set_voice(session, voiceFile.absolutePath, null) == 0)
      val chunks = text.trim().splitToSequence(Regex("""(?<=[.!?])\s+|[\r\n]+"""))
        .flatMap { sentence -> Regex("""\S.{0,179}(?=\s|$)|\S{1,180}""").findAll(sentence) }
      for (chunk in chunks) {
        if (id != requestId.get()) break
        val count = IntByReference()
        val pcm = engine.crispasr_session_synthesize(session, chunk.value.trim(), count)
          ?: error("Kokoro produced no audio")
        val samples = try {
          require(count.value > 0)
          pcm.getFloatArray(0, count.value)
        } finally {
          engine.crispasr_pcm_free(pcm)
        }
        if (id == requestId.get()) play(samples, id, serial)
      }
    } finally {
      engine.crispasr_session_close(session)
    }
  }

  private fun play(samples: FloatArray, id: Int, serial: Int?) {
    val pcm = ShortArray(samples.size) { index -> (samples[index].coerceIn(-1f, 1f) * 32767).toInt().toShort() }
    val track = AudioTrack.Builder()
      .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
      .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT)
        .setSampleRate(24000).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
      .setTransferMode(AudioTrack.MODE_STATIC)
      .setBufferSizeInBytes(pcm.size * Short.SIZE_BYTES)
      .build()
    var playing = false
    try {
      check(track.write(pcm, 0, pcm.size, AudioTrack.WRITE_BLOCKING) == pcm.size)
      synchronized(playbackLock) {
        if (id != requestId.get()) return
        playback = track
        track.play()
        playing = true
      }
      emitPlayback(serial, true)
      val deadline = android.os.SystemClock.elapsedRealtime() + samples.size * 1000L / 24000 + 2000L
      while (id == requestId.get() && track.playbackHeadPosition < samples.size &&
        android.os.SystemClock.elapsedRealtime() < deadline) {
        Thread.sleep(35)
      }
    } finally {
      synchronized(playbackLock) {
        if (playback === track) playback = null
        track.release()
      }
      if (playing) emitPlayback(serial, false)
    }
  }

  private fun cancelPlayback(): Int = synchronized(playbackLock) {
    val id = requestId.incrementAndGet()
    playback?.pause()
    deviceVoices.stop()
    id
  }

  @ReactMethod
  fun stop() {
    cancelPlayback()
  }

  override fun invalidate() {
    cancelPlayback()
    deviceVoices.close()
    worker.shutdownNow()
    super.invalidate()
  }
}
