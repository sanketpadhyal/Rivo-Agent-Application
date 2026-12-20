package com.rivoagent.v4

import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext

internal class RivoDeviceVoices(
  private val context: ReactApplicationContext,
  private val onPlayback: (Int, Boolean) -> Unit
) {
  private val main = Handler(Looper.getMainLooper())
  private var engine: TextToSpeech? = null
  private var initialized = false
  private val waiting = mutableListOf<(TextToSpeech?) -> Unit>()
  private var active: Playback? = null

  private data class Playback(
    val serial: Int,
    val parts: List<String>,
    val promise: Promise,
    var index: Int = 0
  ) {
    val utteranceId: String get() = "rivo-device-$serial-$index"
  }

  private fun withEngine(action: (TextToSpeech?) -> Unit) {
    if (initialized) {
      action(engine)
      return
    }
    waiting.add(action)
    if (engine != null) return
    engine = TextToSpeech(context) { status ->
      main.post {
        val ready = engine?.takeIf { status == TextToSpeech.SUCCESS }
        if (ready == null) {
          engine?.shutdown()
          engine = null
        } else {
          ready.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String) {
              main.post { active?.takeIf { it.utteranceId == id }?.let { onPlayback(it.serial, true) } }
            }

            override fun onDone(id: String) {
              main.post {
                val current = active?.takeIf { it.utteranceId == id } ?: return@post
                current.index += 1
                if (current.index == current.parts.size) finish()
                else playNext(ready, current)
              }
            }

            @Deprecated("Used by Android engines that return no error code")
            override fun onError(id: String) {
              main.post { if (active?.utteranceId == id) finish("Android could not read this text aloud.") }
            }

            override fun onError(id: String, errorCode: Int) {
              @Suppress("DEPRECATION")
              onError(id)
            }
          })
        }
        initialized = ready != null
        val callbacks = waiting.toList()
        waiting.clear()
        callbacks.forEach { it(ready) }
      }
    }
  }

  private fun findVoice(tts: TextToSpeech): Voice? =
    tts.voices.orEmpty().filter { voice ->
      voice.locale.language == "en" && voice.locale.country == "IN" &&
        !voice.isNetworkConnectionRequired &&
        TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in voice.features.orEmpty()
    }.maxByOrNull { it.quality }

  fun availability(promise: Promise) {
    main.post {
      withEngine { tts ->
        val english = tts?.let { findVoice(it) } != null
        val result = Arguments.createMap()
        result.putBoolean("indianEnglish", english)
        promise.resolve(result)
      }
    }
  }

  fun speak(text: String, serial: Int, isCurrent: () -> Boolean, promise: Promise) {
    main.post {
      withEngine { tts ->
        if (!isCurrent()) {
          promise.resolve(null)
          return@withEngine
        }
        val english = tts?.let { findVoice(it) }
        if (tts == null || english == null) {
          promise.reject("DEVICE_VOICE_MISSING", "Install English (India) in Android’s offline voice settings.")
          return@withEngine
        }
        if (tts.setVoice(english) != TextToSpeech.SUCCESS) {
          promise.reject("DEVICE_VOICE_FAILED", "Android could not use its offline Indian English voice.")
          return@withEngine
        }
        val parts = splitSpeech(text)
        if (parts.isEmpty()) {
          promise.resolve(null)
          return@withEngine
        }
        val playback = Playback(serial, parts, promise)
        active = playback
        playNext(tts, playback)
      }
    }
  }

  private fun splitSpeech(text: String): List<String> {
    val limit = TextToSpeech.getMaxSpeechInputLength() / 2
    val parts = mutableListOf<String>()
    val sentence = StringBuilder()
    for (word in text.split(Regex("""\s+""")).filter(String::isNotBlank).flatMap { it.chunked(limit) }) {
      if (sentence.length + word.length + 1 > limit && sentence.isNotEmpty()) {
        parts.add(sentence.toString())
        sentence.clear()
      }
      if (sentence.isNotEmpty()) sentence.append(' ')
      sentence.append(word)
    }
    if (sentence.isNotEmpty()) parts.add(sentence.toString())
    return parts
  }

  private fun playNext(tts: TextToSpeech, playback: Playback) {
    if (tts.speak(playback.parts[playback.index], TextToSpeech.QUEUE_FLUSH, null, playback.utteranceId) != TextToSpeech.SUCCESS) {
      finish("Android could not start its offline Indian English voice.")
    }
  }

  private fun finish(error: String? = null) {
    val playback = active ?: return
    active = null
    onPlayback(playback.serial, false)
    if (error == null) playback.promise.resolve(null)
    else playback.promise.reject("DEVICE_VOICE_FAILED", error)
  }

  fun stop() {
    main.post {
      finish()
      engine?.stop()
    }
  }

  fun install(promise: Promise) {
    main.post {
      try {
        context.startActivity(Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        promise.resolve(null)
      } catch (error: Exception) {
        promise.reject("VOICE_SETTINGS_UNAVAILABLE", "Open Android text-to-speech settings to install voices.", error)
      }
    }
  }

  fun close() {
    main.post {
      finish()
      engine?.shutdown()
      engine = null
      initialized = false
      val callbacks = waiting.toList()
      waiting.clear()
      callbacks.forEach { it(null) }
    }
  }
}
