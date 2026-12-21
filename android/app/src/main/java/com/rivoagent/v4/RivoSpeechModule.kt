package com.rivoagent.v4

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.util.Log
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class RivoSpeechModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val lock = Any()
  private val activeSerial = AtomicInteger(0)
  @Volatile private var speechRate: Float = 1.0f
  private val worker = Executors.newSingleThreadExecutor()
  private val synthWorker = Executors.newSingleThreadExecutor()
  private val playerLock = Any()
  private var activePlayer: MediaPlayer? = null
  @Volatile private var activeDoneLatch: CountDownLatch? = null
  @Volatile private var ttsNeedsRebind = false
  private var tts: TextToSpeech? = null
  private var ready = false
  private var initLatch = CountDownLatch(1)
  private val synthLatches = ConcurrentHashMap<String, SynthOutcome>()

  private class SynthOutcome {
    val latch = CountDownLatch(1)
    @Volatile var ok = false
  }

  init {
    ensureTts()
  }

  override fun getName() = "RivoSpeech"

  private fun ensureTts() {
    synchronized(lock) {
      if (tts != null) return
      initLatch = CountDownLatch(1)
      lateinit var engine: TextToSpeech
      engine = TextToSpeech(context.applicationContext) { status ->
        synchronized(lock) {
          if (tts !== engine) return@synchronized
          ready = status == TextToSpeech.SUCCESS
        }
        initLatch.countDown()
      }
      engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) {}

        override fun onDone(utteranceId: String?) {
          if (utteranceId == null) return
          synthLatches[utteranceId]?.let {
            it.ok = true
            it.latch.countDown()
          }
        }

        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String?) {
          if (utteranceId == null) return
          synthLatches[utteranceId]?.let {
            it.ok = false
            it.latch.countDown()
          }
        }

        override fun onError(utteranceId: String?, errorCode: Int) {
          if (utteranceId == null) return
          synthLatches[utteranceId]?.let {
            it.ok = false
            it.latch.countDown()
          }
        }

        override fun onStop(utteranceId: String?, interrupted: Boolean) {
          if (utteranceId == null) return
          synthLatches[utteranceId]?.let {
            it.ok = false
            it.latch.countDown()
          }
        }
      })
      tts = engine
    }
  }

  private fun isOnline(): Boolean {
    return try {
      val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
      val net = cm.activeNetwork ?: return false
      val caps = cm.getNetworkCapabilities(net) ?: return false
      caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
        caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    } catch (_: Exception) {
      false
    }
  }

  private fun voiceGenderScore(voice: Voice): Int {
    val name = voice.name.lowercase(Locale.US)
    val features = voice.features?.joinToString(" ")?.lowercase(Locale.US) ?: ""
    val combined = "$name $features"
    if (Regex("(\\bmale\\b|\\bman\\b|enb|ene|end-male|rishi|prabhat|madhur|iol|iob-male)").containsMatchIn(combined)) {
      return -100
    }
    if (Regex("(female|woman|ena|end|enc|ahp|sfg|tpf|iob|iod|khm|f0|kavya|veena|neerja|aditi|raveena|heera)").containsMatchIn(combined)) {
      return 100
    }
    return 0
  }

  private fun scoreVoice(voice: Voice, allowNetwork: Boolean): Int {
    if (voice.locale.language != "en") return -1000
    if (!allowNetwork && voice.isNetworkConnectionRequired) return -1000
    var score = voiceGenderScore(voice)
    if (score < 0) return -1000
    if (voice.locale.country.equals("IN", true)) score += 80
    else if (voice.locale.country.equals("US", true)) score += 30
    else if (voice.locale.country.equals("GB", true)) score += 25
    score += when {
      voice.quality >= Voice.QUALITY_VERY_HIGH -> 120
      voice.quality >= Voice.QUALITY_HIGH -> 80
      voice.quality >= Voice.QUALITY_NORMAL -> 30
      else -> 0
    }
    if (voice.name.contains("-network", ignoreCase = true) && allowNetwork) score += 25
    if (voice.latency <= Voice.LATENCY_NORMAL) score += 15
    return score
  }

  private fun configureBestFemaleVoice(engine: TextToSpeech, allowNetwork: Boolean) {
    try {
      val voices = engine.voices?.toList() ?: emptyList()
      val preferred = voices
        .filter { it.locale.language == "en" }
        .maxByOrNull { scoreVoice(it, allowNetwork) }
      if (preferred != null && scoreVoice(preferred, allowNetwork) > 0) {
        engine.voice = preferred
        Log.d("RivoSpeech", "Selected voice=${preferred.name} locale=${preferred.locale} quality=${preferred.quality} network=${preferred.isNetworkConnectionRequired}")
      } else {
        val indianLocale = Locale.forLanguageTag("en-IN")
        val res = engine.setLanguage(indianLocale)
        if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
          engine.setLanguage(Locale.ENGLISH)
        }
      }
      engine.setPitch(1.0f)
      engine.setSpeechRate(0.98f)
    } catch (_: Exception) {
    }
  }

  private fun splitSpeechChunks(text: String): List<String> {
    val cleaned = text.replace(Regex("\\s+"), " ").trim()
    if (cleaned.isEmpty()) return emptyList()
    val chunks = mutableListOf<String>()
    var remaining = cleaned
    var first = true
    while (remaining.isNotEmpty()) {
      val targetMax = if (first) 150 else 420
      first = false
      if (remaining.length <= targetMax) {
        chunks.add(remaining)
        break
      }
      val window = remaining.substring(0, targetMax)
      val sentenceBreak = maxOf(
        window.lastIndexOf(". "),
        window.lastIndexOf("? "),
        window.lastIndexOf("! "),
      )
      val clauseBreak = maxOf(window.lastIndexOf(", "), window.lastIndexOf("; "))
      val splitAt = when {
        sentenceBreak >= 35 -> sentenceBreak + 1
        clauseBreak >= 45 -> clauseBreak + 1
        else -> window.lastIndexOf(' ').let { if (it >= 30) it else targetMax }
      }
      val part = remaining.substring(0, splitAt).trim()
      if (part.isNotEmpty()) chunks.add(part)
      remaining = remaining.substring(splitAt).trim()
    }
    return chunks
  }

  private fun resetAndRebindTts(): TextToSpeech? {
    synchronized(lock) {
      try {
        tts?.shutdown()
      } catch (_: Exception) {
      }
      tts = null
      ready = false
    }
    ensureTts()
    try {
      initLatch.await(6, TimeUnit.SECONDS)
    } catch (_: InterruptedException) {
      return null
    }
    return synchronized(lock) {
      if (ready) tts else null
    }
  }

  private fun synthesizeChunk(engine: TextToSpeech, chunk: String, uttId: String, file: File): Boolean {
    val outcome = SynthOutcome()
    synthLatches[uttId] = outcome
    try {
      val params = Bundle()
      val queued = try {
        engine.synthesizeToFile(chunk, params, file, uttId)
      } catch (e: Exception) {
        Log.w("RivoSpeech", "synthesizeToFile exception: ${e.message}")
        TextToSpeech.ERROR
      }
      if (queued != TextToSpeech.SUCCESS) return false
      outcome.latch.await(10, TimeUnit.SECONDS)
      return outcome.ok && file.isFile && file.length() > 44L
    } finally {
      synthLatches.remove(uttId)
    }
  }

  private fun playWavFile(file: File, serial: Int): Boolean {
    if (serial != activeSerial.get()) return false
    val doneLatch = CountDownLatch(1)
    val player = MediaPlayer()
    var completed = false
    val inCall = RivoAudioRouter.isCallActive
    val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    var mediaFocusRequest: AudioFocusRequest? = null
    try {
      RivoAudioRouter.isAiSpeaking = inCall
      if (inCall) {
        RivoAudioRouter.ensureCallRoute(context)
      } else if (am != null) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
            .setAudioAttributes(
              AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()
            )
            .build()
          mediaFocusRequest = req
          am.requestAudioFocus(req)
        }
      }

      val usage = if (inCall) {
        AudioAttributes.USAGE_VOICE_COMMUNICATION
      } else {
        AudioAttributes.USAGE_MEDIA
      }
      player.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(usage)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build(),
      )
      player.setVolume(1.0f, 1.0f)
      player.setDataSource(file.absolutePath)
      player.setOnCompletionListener {
        completed = true
        doneLatch.countDown()
      }
      player.setOnErrorListener { _, what, extra ->
        Log.w("RivoSpeech", "MediaPlayer error what=$what extra=$extra inCall=$inCall")
        doneLatch.countDown()
        true
      }
      player.prepare()
      if (am != null) {
        val stream = if (inCall) AudioManager.STREAM_VOICE_CALL else AudioManager.STREAM_MUSIC
        Log.d(
          "RivoSpeech",
          "Playing serial=$serial inCall=$inCall route=${RivoAudioRouter.currentRouteLabel(context)} " +
            "vol=${am.getStreamVolume(stream)}/${am.getStreamMaxVolume(stream)} mute=${am.isStreamMute(stream)}"
        )
      }
      synchronized(playerLock) {
        if (serial != activeSerial.get()) {
          player.release()
          return false
        }
        activePlayer = player
        activeDoneLatch = doneLatch
        player.start()
      }
      doneLatch.await(120, TimeUnit.SECONDS)
      return completed
    } catch (e: Exception) {
      Log.w("RivoSpeech", "playWavFile error: ${e.message}")
      return false
    } finally {
      if (inCall) {
        RivoAudioRouter.isAiSpeaking = false
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && am != null && mediaFocusRequest != null) {
        try {
          am.abandonAudioFocusRequest(mediaFocusRequest)
        } catch (_: Exception) {
        }
      }
      synchronized(playerLock) {
        if (activePlayer === player) activePlayer = null
        if (activeDoneLatch === doneLatch) activeDoneLatch = null
      }
      try {
        if (player.isPlaying) player.stop()
      } catch (_: Exception) {
      }
      try {
        player.release()
      } catch (_: Exception) {
      }
    }
  }

  @ReactMethod
  fun setSpeed(rate: Double) {
    speechRate = rate.toFloat().coerceIn(0.5f, 2.0f)
  }

  @ReactMethod
  fun speak(text: String, serial: Int, promise: Promise) {
    activeSerial.set(serial)
    stopActivePlaybackOnly()
    Log.d("RivoSpeech", "speak requested serial=$serial len=${text.length}")
    val clean = text.trim()
    if (clean.isEmpty()) {
      emitPlayback(serial, false)
      promise.resolve(null)
      return
    }
    ensureTts()
    promise.resolve(null)

    worker.execute {
      if (serial != activeSerial.get()) return@execute
      try {
        initLatch.await(6, TimeUnit.SECONDS)
      } catch (_: InterruptedException) {
        Thread.interrupted()
        return@execute
      }
      var activeEngine: TextToSpeech? = null
      var isReady = false
      synchronized(lock) {
        activeEngine = tts
        isReady = ready
      }
      val engine: TextToSpeech? = if (!isReady || activeEngine == null || ttsNeedsRebind) {
        ttsNeedsRebind = false
        resetAndRebindTts()
      } else {
        activeEngine
      }
      if (engine == null || serial != activeSerial.get()) {
        emitPlayback(serial, false)
        return@execute
      }

      val inCallAtStart = RivoAudioRouter.isCallActive
      if (inCallAtStart) {
        RivoAudioRouter.isAiSpeaking = true
      }

      val online = isOnline()
      configureBestFemaleVoice(engine, online)
      try {
        engine.setSpeechRate(speechRate)
      } catch (_: Exception) {
      }
      val chunks = splitSpeechChunks(clean)
      if (chunks.isEmpty()) {
        RivoAudioRouter.isAiSpeaking = false
        emitPlayback(serial, false)
        return@execute
      }

      var startedEventSent = false
      val tempFiles = mutableListOf<File>()
      var nextFuture: Future<Boolean>? = null
      var nextWav: File? = null
      var currentEngine: TextToSpeech = engine
      try {
        for (i in chunks.indices) {
          if (serial != activeSerial.get()) break
          val wav = nextWav ?: File(context.cacheDir, "rivo_tts_${serial}_$i.wav").also { tempFiles.add(it) }
          val uttId = "rivo:$serial:$i"
          var ok = if (nextFuture != null) {
            runCatching { nextFuture!!.get() }.getOrDefault(false)
          } else {
            synthesizeChunk(currentEngine, chunks[i], uttId, wav)
          }
          nextFuture = null
          nextWav = null
          if (!ok && online && serial == activeSerial.get()) {
            configureBestFemaleVoice(currentEngine, false)
            ok = synthesizeChunk(currentEngine, chunks[i], "${uttId}_off", wav)
          }
          if (!ok && serial == activeSerial.get()) {
            Log.w("RivoSpeech", "TTS synthesis failed; rebinding TTS service and retrying chunk $i")
            val rebound = resetAndRebindTts()
            if (rebound != null && serial == activeSerial.get()) {
              currentEngine = rebound
              configureBestFemaleVoice(currentEngine, false)
              try {
                currentEngine.setSpeechRate(speechRate)
              } catch (_: Exception) {
              }
              ok = synthesizeChunk(currentEngine, chunks[i], "${uttId}_rebind", wav)
            }
          }
          if (!ok || serial != activeSerial.get()) break
          if (i + 1 < chunks.size && serial == activeSerial.get()) {
            val prefetchFile = File(context.cacheDir, "rivo_tts_${serial}_${i + 1}.wav")
            tempFiles.add(prefetchFile)
            nextWav = prefetchFile
            val nextIdx = i + 1
            val prefetchEngine = currentEngine
            nextFuture = synthWorker.submit<Boolean> {
              if (serial != activeSerial.get()) false
              else synthesizeChunk(prefetchEngine, chunks[nextIdx], "rivo:$serial:$nextIdx", prefetchFile)
            }
          }
          if (!startedEventSent) {
            startedEventSent = true
            emitPlayback(serial, true)
          }
          playWavFile(wav, serial)
          wav.delete()
        }
      } finally {
        RivoAudioRouter.isAiSpeaking = false
        nextFuture?.cancel(true)
        tempFiles.forEach { runCatching { it.delete() } }
        if (serial == activeSerial.get()) {
          emitPlayback(serial, false)
        }
      }
    }
  }

  private fun stopActivePlaybackOnly() {
    RivoAudioRouter.isAiSpeaking = false
    val latchToRelease: CountDownLatch?
    synchronized(playerLock) {
      latchToRelease = activeDoneLatch
      activeDoneLatch = null
      try {
        activePlayer?.let {
          if (it.isPlaying) it.stop()
          it.release()
        }
      } catch (_: Exception) {
      }
      activePlayer = null
    }
    latchToRelease?.countDown()
    val hadPendingSynth = synthLatches.isNotEmpty()
    try {
      if (hadPendingSynth) {
        tts?.stop()
        ttsNeedsRebind = true
      }
    } catch (_: Exception) {
      ttsNeedsRebind = true
    }
    synthLatches.values.forEach {
      it.ok = false
      it.latch.countDown()
    }
  }

  @ReactMethod
  fun stop() {
    val prev = activeSerial.incrementAndGet() - 1
    Log.d("RivoSpeech", "stop requested prevSerial=$prev newSerial=${activeSerial.get()}")
    stopActivePlaybackOnly()
    emitPlayback(prev, false)
  }

  private fun emitPlayback(serial: Int, playing: Boolean) {
    if (!context.hasActiveReactInstance()) return
    try {
      val data = Arguments.createMap()
      data.putInt("serial", serial)
      data.putBoolean("playing", playing)
      context.emitDeviceEvent("RivoSpeechPlayback", data)
    } catch (_: Exception) {
    }
  }

  override fun invalidate() {
    activeSerial.incrementAndGet()
    stopActivePlaybackOnly()
    synchronized(lock) {
      try {
        tts?.shutdown()
      } catch (_: Exception) {
      }
      tts = null
      ready = false
    }
    worker.shutdownNow()
    synthWorker.shutdownNow()
    super.invalidate()
  }
}
