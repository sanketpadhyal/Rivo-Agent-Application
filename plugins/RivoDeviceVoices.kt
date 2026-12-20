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

  private data class SpeechPart(val text: String, val voice: Voice)
  private data class Playback(
    val serial: Int,
    val parts: List<SpeechPart>,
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

  private fun findVoice(tts: TextToSpeech, language: String): Voice? =
    tts.voices.orEmpty().filter { voice ->
      voice.locale.language == language && voice.locale.country == "IN" &&
        !voice.isNetworkConnectionRequired &&
        TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in voice.features.orEmpty()
    }.maxByOrNull { it.quality }

  fun availability(promise: Promise) {
    main.post {
      withEngine { tts ->
        val english = tts?.let { findVoice(it, "en") } != null
        val hindi = tts?.let { findVoice(it, "hi") } != null
        val result = Arguments.createMap()
        result.putBoolean("indianEnglish", english)
        result.putBoolean("mixedHindiEnglish", english && hindi)
        promise.resolve(result)
      }
    }
  }

  fun speak(text: String, mixed: Boolean, serial: Int, isCurrent: () -> Boolean, promise: Promise) {
    main.post {
      withEngine { tts ->
        if (!isCurrent()) {
          promise.resolve(null)
          return@withEngine
        }
        val english = tts?.let { findVoice(it, "en") }
        val hindi = if (mixed) tts?.let { findVoice(it, "hi") } else null
        if (tts == null || english == null || (mixed && hindi == null)) {
          promise.reject("DEVICE_VOICE_MISSING", "Install the required offline voices in Android speech settings.")
          return@withEngine
        }
        val parts = splitSpeech(text, english, hindi)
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

  private fun splitSpeech(text: String, english: Voice, hindi: Voice?): List<SpeechPart> {
    val limit = TextToSpeech.getMaxSpeechInputLength() / 2
    val parts = mutableListOf<SpeechPart>()
    var voice = english
    val sentence = StringBuilder()
    fun flush() {
      if (sentence.isNotEmpty()) parts.add(SpeechPart(sentence.toString(), voice))
      sentence.clear()
    }
    for (word in text.split(Regex("\\s+")).filter(String::isNotBlank).flatMap { it.chunked(limit) }) {
      val next = when {
        hindi != null && word.any { it in '\u0900'..'\u097F' } -> hindi
        word.any { it in 'a'..'z' || it in 'A'..'Z' } -> english
        else -> voice
      }
      if (next != voice || sentence.length + word.length + 1 > limit) flush()
      voice = next
      if (sentence.isNotEmpty()) sentence.append(' ')
      sentence.append(word)
    }
    flush()
    return parts
  }

  private fun playNext(tts: TextToSpeech, playback: Playback) {
    val part = playback.parts[playback.index]
    if (tts.setVoice(part.voice) != TextToSpeech.SUCCESS ||
      tts.speak(part.text, TextToSpeech.QUEUE_FLUSH, null, playback.utteranceId) != TextToSpeech.SUCCESS) {
      finish("Android could not start the selected offline voice.")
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
