package com.rivoagent.v4

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.concurrent.atomic.AtomicInteger

class RivoSpeechModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val requestId = AtomicInteger()
  private val deviceVoices = RivoDeviceVoices(context) { serial, playing ->
    if (context.hasActiveReactInstance()) {
      val event = Arguments.createMap()
      event.putInt("serial", serial)
      event.putBoolean("playing", playing)
      context.emitDeviceEvent("RivoSpeechPlayback", event)
    }
  }

  override fun getName() = "RivoSpeech"

  @ReactMethod
  fun getDeviceVoices(promise: Promise) = deviceVoices.availability(promise)

  @ReactMethod
  fun installDeviceVoices(promise: Promise) = deviceVoices.install(promise)

  @ReactMethod
  fun speakIndianEnglish(text: String, serial: Int, promise: Promise) {
    stop()
    val id = requestId.get()
    deviceVoices.speak(text, serial, { id == requestId.get() }, promise)
  }

  @ReactMethod
  fun stop() {
    requestId.incrementAndGet()
    deviceVoices.stop()
  }

  override fun invalidate() {
    requestId.incrementAndGet()
    deviceVoices.close()
    super.invalidate()
  }
}
