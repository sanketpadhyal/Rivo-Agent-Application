package com.rivoagent.v4

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.util.Log

object RivoAudioRouter {
  private const val TAG = "RivoVoiceCall"

  @Volatile var isCallActive: Boolean = false
    private set
  @Volatile var preferSpeaker: Boolean = true
    private set
  @Volatile var isAiSpeaking: Boolean = false
  @Volatile var callStartTimeMs: Long = 0L
    private set

  private var savedMode: Int = AudioManager.MODE_NORMAL
  private var savedSpeakerOn: Boolean = false
  private var hasSavedAudioState: Boolean = false
  private var focusRequest: AudioFocusRequest? = null
  private val legacyFocusListener = AudioManager.OnAudioFocusChangeListener { change ->
    Log.d(TAG, "Audio focus changed: $change")
  }

  private val headsetTypes = setOf(
    AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
    AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
    AudioDeviceInfo.TYPE_BLE_HEADSET,
    AudioDeviceInfo.TYPE_WIRED_HEADSET,
    AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
    AudioDeviceInfo.TYPE_USB_HEADSET,
    AudioDeviceInfo.TYPE_HEARING_AID
  )

  @Synchronized
  fun enterCallAudio(context: Context, speaker: Boolean = true) {
    val am = context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    if (!hasSavedAudioState) {
      savedMode = am.mode
      @Suppress("DEPRECATION")
      savedSpeakerOn = am.isSpeakerphoneOn
      hasSavedAudioState = true
      callStartTimeMs = System.currentTimeMillis()
    }
    isCallActive = true
    preferSpeaker = speaker

    requestCallAudioFocus(am)

    try {
      am.mode = AudioManager.MODE_IN_COMMUNICATION
    } catch (e: Exception) {
      Log.w(TAG, "Failed to set MODE_IN_COMMUNICATION: ${e.message}")
    }

    ensureMinimumCallVolume(am)
    applyRoute(am, speaker)
    Log.d(
      TAG,
      "Entered call audio mode=${am.mode} route=${currentRouteLabel(context)} " +
        "voiceVol=${am.getStreamVolume(AudioManager.STREAM_VOICE_CALL)}/${am.getStreamMaxVolume(AudioManager.STREAM_VOICE_CALL)}"
    )
  }

  @Synchronized
  fun setSpeakerphone(context: Context, enabled: Boolean) {
    preferSpeaker = enabled
    if (!isCallActive) return
    val am = context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    try {
      if (am.mode != AudioManager.MODE_IN_COMMUNICATION) {
        am.mode = AudioManager.MODE_IN_COMMUNICATION
      }
    } catch (_: Exception) {
    }
    applyRoute(am, enabled)
  }

  @Synchronized
  fun ensureCallRoute(context: Context) {
    if (!isCallActive) return
    val am = context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    try {
      if (am.mode != AudioManager.MODE_IN_COMMUNICATION) {
        am.mode = AudioManager.MODE_IN_COMMUNICATION
      }
    } catch (_: Exception) {
    }
    ensureMinimumCallVolume(am)
    applyRoute(am, preferSpeaker)
  }

  @Synchronized
  fun exitCallAudio(context: Context) {
    val am = context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    isCallActive = false
    isAiSpeaking = false
    preferSpeaker = true
    callStartTimeMs = 0L

    if (am != null) {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          am.clearCommunicationDevice()
        } else {
          @Suppress("DEPRECATION")
          am.isSpeakerphoneOn = if (hasSavedAudioState) savedSpeakerOn else false
        }
      } catch (e: Exception) {
        Log.w(TAG, "Failed to clear communication device: ${e.message}")
      }

      try {
        am.mode = if (hasSavedAudioState) savedMode else AudioManager.MODE_NORMAL
      } catch (e: Exception) {
        Log.w(TAG, "Failed to restore audio mode: ${e.message}")
      }

      abandonCallAudioFocus(am)
    }

    hasSavedAudioState = false
    Log.d(TAG, "Exited call audio mode=${am?.mode}")
  }

  fun currentRouteLabel(context: Context): String {
    val am = context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
      ?: return "Speaker"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val current = try {
        am.communicationDevice
      } catch (_: Exception) {
        null
      }
      if (current != null) {
        return when (current.type) {
          AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> "Speaker"
          AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
          AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
          AudioDeviceInfo.TYPE_BLE_HEADSET -> "Bluetooth"
          AudioDeviceInfo.TYPE_WIRED_HEADSET,
          AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
          AudioDeviceInfo.TYPE_USB_HEADSET -> "Headset"
          AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> "Earpiece"
          else -> "Speaker"
        }
      }
    }
    return if (preferSpeaker) "Speaker" else "Earpiece"
  }

  fun hasExternalHeadset(context: Context): Boolean {
    val am = context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
      ?: return false
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        am.availableCommunicationDevices.any { it.type in headsetTypes }
      } else {
        @Suppress("DEPRECATION")
        am.isWiredHeadsetOn || am.isBluetoothScoOn
      }
    } catch (_: Exception) {
      false
    }
  }

  private fun applyRoute(am: AudioManager, speaker: Boolean) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val devices = am.availableCommunicationDevices
        val headset = devices.firstOrNull {
          it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
            it.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
            it.type == AudioDeviceInfo.TYPE_USB_HEADSET ||
            it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
            it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
            it.type == AudioDeviceInfo.TYPE_HEARING_AID
        }
        val builtinSpeaker = devices.firstOrNull {
          it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
        }
        val builtinEarpiece = devices.firstOrNull {
          it.type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
        }
        val target = when {
          headset != null -> headset
          speaker && builtinSpeaker != null -> builtinSpeaker
          !speaker && builtinEarpiece != null -> builtinEarpiece
          builtinSpeaker != null -> builtinSpeaker
          else -> null
        }
        if (target != null) {
          val ok = am.setCommunicationDevice(target)
          Log.d(TAG, "setCommunicationDevice type=${target.type} ok=$ok")
        }
      } else {
        @Suppress("DEPRECATION")
        val hasHeadset = am.isWiredHeadsetOn || am.isBluetoothScoOn
        @Suppress("DEPRECATION")
        am.isSpeakerphoneOn = if (hasHeadset) false else speaker
      }
    } catch (e: Exception) {
      Log.w(TAG, "applyRoute error: ${e.message}")
    }
  }

  private fun ensureMinimumCallVolume(am: AudioManager) {
    try {
      val current = am.getStreamVolume(AudioManager.STREAM_VOICE_CALL)
      if (current == 0) {
        val max = am.getStreamMaxVolume(AudioManager.STREAM_VOICE_CALL)
        val fallback = (max * 0.65f).toInt().coerceAtLeast(1)
        am.setStreamVolume(AudioManager.STREAM_VOICE_CALL, fallback, 0)
        Log.d(TAG, "Raised STREAM_VOICE_CALL from 0 to $fallback/$max")
      }
    } catch (_: Exception) {
    }
  }

  private fun requestCallAudioFocus(am: AudioManager) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        if (focusRequest == null) {
          val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()
          focusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(attrs)
            .setWillPauseWhenDucked(false)
            .setOnAudioFocusChangeListener(legacyFocusListener)
            .build()
        }
        focusRequest?.let { am.requestAudioFocus(it) }
      } else {
        @Suppress("DEPRECATION")
        am.requestAudioFocus(
          legacyFocusListener,
          AudioManager.STREAM_VOICE_CALL,
          AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
        )
      }
    } catch (e: Exception) {
      Log.w(TAG, "requestCallAudioFocus failed: ${e.message}")
    }
  }

  private fun abandonCallAudioFocus(am: AudioManager) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        focusRequest?.let { am.abandonAudioFocusRequest(it) }
      } else {
        @Suppress("DEPRECATION")
        am.abandonAudioFocus(legacyFocusListener)
      }
    } catch (_: Exception) {
    }
  }
}
