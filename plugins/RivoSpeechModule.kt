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

private interface PiperEngine : Library {
  fun crispasr_session_open_explicit(path: String, backend: String, threads: Int): Pointer?
  fun crispasr_session_synthesize(session: Pointer, text: String, sampleCount: IntByReference): Pointer?
  fun crispasr_pcm_free(pcm: Pointer)
  fun crispasr_session_close(session: Pointer)
}

class RivoSpeechModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val worker = Executors.newSingleThreadExecutor()
  private val requestId = AtomicInteger()
  private val playbackLock = Any()
  private var playback: AudioTrack? = null

  override fun getName() = "RivoSpeech"

  @ReactMethod
  fun speak(text: String, promise: Promise) = startSpeech(text, null, promise)

  @ReactMethod
  fun speakWithStatus(text: String, serial: Int, promise: Promise) = startSpeech(text, serial, promise)

  private fun emitPlayback(serial: Int?, playing: Boolean) {
    if (serial == null || !context.hasActiveReactInstance()) return
    val data = Arguments.createMap()
    data.putInt("serial", serial)
    data.putBoolean("playing", playing)
    context.emitDeviceEvent("RivoSpeechPlayback", data)
  }

  private fun startSpeech(text: String, serial: Int?, promise: Promise) {
    if ("arm64-v8a" !in Build.SUPPORTED_ABIS) {
      promise.reject("UNSUPPORTED_VOICE_DEVICE", "Piper playback requires an ARM64 Android device.")
      return
    }
    val model = File(context.filesDir, "models/piper-en_US-lessac-medium-f16.gguf")
    if (!model.isFile) {
      promise.reject("VOICE_MODEL_MISSING", "Download Piper US Lessac in Models → Voice to read replies aloud.")
      return
    }
    val id = cancelPlayback()
    try {
      worker.execute {
        try {
          if (id == requestId.get()) synthesize(model, text, id, serial)
          promise.resolve(null)
        } catch (error: Exception) {
          if (id == requestId.get()) promise.reject("VOICE_PLAYBACK_FAILED", "Could not play the Piper voice.", error)
          else promise.resolve(null)
        } catch (error: LinkageError) {
          if (id == requestId.get()) promise.reject("VOICE_RUNTIME_UNAVAILABLE", "The Piper runtime could not load.", error)
          else promise.resolve(null)
        }
      }
    } catch (error: RejectedExecutionException) {
      promise.reject("VOICE_RUNTIME_UNAVAILABLE", "The Piper runtime is unavailable.", error)
    }
  }

  private fun synthesize(model: File, text: String, id: Int, serial: Int?) {
    val engine = Native.load("crispasr", PiperEngine::class.java)
    val session = engine.crispasr_session_open_explicit(model.absolutePath, "piper", 2)
      ?: error("Could not open Piper model")
    try {
      val chunks = Regex("""\S.{0,419}(?=\s|$)|\S{1,420}""").findAll(text.replace(Regex("\\s+"), " "))
      for (chunk in chunks) {
        if (id != requestId.get()) break
        val count = IntByReference()
        val pcm = engine.crispasr_session_synthesize(session, chunk.value.trim(), count)
          ?: error("Piper produced no audio")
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
        .setSampleRate(22050).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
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
      val deadline = android.os.SystemClock.elapsedRealtime() + samples.size * 1000L / 22050 + 2000L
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
    id
  }

  @ReactMethod
  fun stop() {
    cancelPlayback()
  }

  override fun invalidate() {
    cancelPlayback()
    worker.shutdownNow()
    super.invalidate()
  }
}
