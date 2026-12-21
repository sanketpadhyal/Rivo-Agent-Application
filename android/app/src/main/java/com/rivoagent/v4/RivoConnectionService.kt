package com.rivoagent.v4

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.telecom.CallAudioState
import android.telecom.Connection
import android.telecom.ConnectionRequest
import android.telecom.ConnectionService
import android.telecom.DisconnectCause
import android.telecom.PhoneAccount
import android.telecom.PhoneAccountHandle
import android.telecom.TelecomManager
import android.util.Log

private const val RIVO_PHONE_ACCOUNT_ID = "rivo_ai_voice_call"
private const val RIVO_TELECOM_TAG = "RivoVoiceCall"

object RivoTelecomBridge {
  @Volatile private var activeConnection: RivoVoiceConnection? = null
  @Volatile private var suppressingDisconnectEmit: Boolean = false

  fun phoneAccountHandle(context: Context): PhoneAccountHandle {
    return PhoneAccountHandle(
      ComponentName(context.applicationContext, RivoConnectionService::class.java),
      RIVO_PHONE_ACCOUNT_ID
    )
  }

  private fun ensurePhoneAccount(context: Context): PhoneAccountHandle? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return null
    return try {
      val tm = context.applicationContext.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
        ?: return null
      val handle = phoneAccountHandle(context)
      val account = PhoneAccount.builder(handle, "Rivo AI")
        .setCapabilities(PhoneAccount.CAPABILITY_SELF_MANAGED)
        .addSupportedUriScheme(PhoneAccount.SCHEME_SIP)
        .setShortDescription("Rivo AI live voice call")
        .build()
      tm.registerPhoneAccount(account)
      handle
    } catch (e: Exception) {
      Log.w(RIVO_TELECOM_TAG, "registerPhoneAccount skipped: ${e.message}")
      null
    }
  }

  fun startOutgoingCall(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    try {
      val handle = ensurePhoneAccount(context) ?: return
      val tm = context.applicationContext.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
        ?: return
      if (activeConnection != null) return
      val extras = Bundle().apply {
        putParcelable(TelecomManager.EXTRA_PHONE_ACCOUNT_HANDLE, handle)
        putBoolean(TelecomManager.EXTRA_START_CALL_WITH_SPEAKERPHONE, true)
      }
      val uri = Uri.fromParts(PhoneAccount.SCHEME_SIP, "rivo-ai", null)
      tm.placeCall(uri, extras)
      Log.d(RIVO_TELECOM_TAG, "Telecom placeCall requested")
    } catch (e: Exception) {
      Log.w(RIVO_TELECOM_TAG, "placeCall unavailable, continuing with foreground call service: ${e.message}")
    }
  }

  fun attach(connection: RivoVoiceConnection) {
    activeConnection = connection
  }

  fun detach(connection: RivoVoiceConnection) {
    if (activeConnection === connection) {
      activeConnection = null
    }
  }

  fun setMuted(muted: Boolean) {
    activeConnection?.setMutedFromApp(muted)
  }

  fun setSpeaker(enabled: Boolean) {
    activeConnection?.setSpeakerFromApp(enabled)
  }

  fun endActiveCall() {
    val conn = activeConnection ?: return
    suppressingDisconnectEmit = true
    try {
      conn.setDisconnected(DisconnectCause(DisconnectCause.LOCAL))
      conn.destroy()
    } catch (e: Exception) {
      Log.w(RIVO_TELECOM_TAG, "endActiveCall error: ${e.message}")
    } finally {
      activeConnection = null
      suppressingDisconnectEmit = false
    }
  }

  fun handleExternalDisconnect() {
    if (suppressingDisconnectEmit) return
    activeConnection = null
    RivoVoiceCallModule.emitEndFromNotification()
  }
}

class RivoConnectionService : ConnectionService() {
  override fun onCreateOutgoingConnection(
    connectionManagerPhoneAccount: PhoneAccountHandle?,
    request: ConnectionRequest?
  ): Connection {
    val connection = RivoVoiceConnection(applicationContext).apply {
      setAddress(
        request?.address ?: Uri.fromParts(PhoneAccount.SCHEME_SIP, "rivo-ai", null),
        TelecomManager.PRESENTATION_ALLOWED
      )
      setCallerDisplayName("Rivo AI", TelecomManager.PRESENTATION_ALLOWED)
      setInitializing()
      setActive()
    }
    RivoTelecomBridge.attach(connection)
    connection.applyPreferredRoute()
    Log.d(RIVO_TELECOM_TAG, "Self-managed outgoing connection active")
    return connection
  }

  override fun onCreateOutgoingConnectionFailed(
    connectionManagerPhoneAccount: PhoneAccountHandle?,
    request: ConnectionRequest?
  ) {
    Log.w(RIVO_TELECOM_TAG, "onCreateOutgoingConnectionFailed")
  }
}

class RivoVoiceConnection(private val appContext: Context) : Connection() {
  init {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      connectionProperties = PROPERTY_SELF_MANAGED
      connectionCapabilities = CAPABILITY_MUTE or CAPABILITY_HOLD or CAPABILITY_SUPPORT_HOLD
      audioModeIsVoip = true
    }
  }

  fun applyPreferredRoute() {
    try {
      if (RivoAudioRouter.hasExternalHeadset(appContext)) {
        RivoAudioRouter.ensureCallRoute(appContext)
      } else {
        @Suppress("DEPRECATION")
        setAudioRoute(CallAudioState.ROUTE_SPEAKER)
      }
    } catch (e: Exception) {
      Log.w(RIVO_TELECOM_TAG, "setAudioRoute skipped: ${e.message}")
    }
  }

  fun setSpeakerFromApp(enabled: Boolean) {
    try {
      @Suppress("DEPRECATION")
      setAudioRoute(if (enabled) CallAudioState.ROUTE_SPEAKER else CallAudioState.ROUTE_EARPIECE)
    } catch (_: Exception) {
    }
  }

  fun setMutedFromApp(muted: Boolean) {
    Log.d(RIVO_TELECOM_TAG, "App mute state=$muted")
  }

  @Deprecated("Deprecated in Java")
  override fun onCallAudioStateChanged(state: CallAudioState?) {
    Log.d(RIVO_TELECOM_TAG, "CallAudioState route=${state?.route} muted=${state?.isMuted}")
  }

  override fun onDisconnect() {
    try {
      setDisconnected(DisconnectCause(DisconnectCause.LOCAL))
      destroy()
    } finally {
      RivoTelecomBridge.detach(this)
      RivoTelecomBridge.handleExternalDisconnect()
    }
  }

  override fun onAbort() {
    try {
      setDisconnected(DisconnectCause(DisconnectCause.CANCELED))
      destroy()
    } finally {
      RivoTelecomBridge.detach(this)
      RivoTelecomBridge.handleExternalDisconnect()
    }
  }

  override fun onHold() {
    setOnHold()
  }

  override fun onUnhold() {
    setActive()
  }
}
