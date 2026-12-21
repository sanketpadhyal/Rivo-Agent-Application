package com.rivoagent.v4

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Build
import android.os.IBinder
import android.util.Log
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.core.graphics.drawable.IconCompat
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

private const val LEGACY_VOICE_CALL_CHANNEL_ID = "rivo_voice_call"
private const val VOICE_CALL_CHANNEL_ID = "rivo_voice_call_v2"
private const val VOICE_CALL_CHANNEL_NAME = "Rivo Voice Call"
private const val VOICE_CALL_NOTIF_ID = 49201
private const val ACTION_START_CALL = "com.rivoagent.v4.ACTION_START_CALL"
private const val ACTION_UPDATE_CALL = "com.rivoagent.v4.ACTION_UPDATE_CALL"
private const val ACTION_END_CALL = "com.rivoagent.v4.ACTION_END_CALL"
private const val CALL_SERVICE_TAG = "RivoVoiceCall"

class RivoVoiceCallService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_END_CALL) {
      cleanupCall(notifyJs = true)
      stopSelf()
      return START_NOT_STICKY
    }

    ensureChannel()

    if (!RivoAudioRouter.isCallActive) {
      RivoAudioRouter.enterCallAudio(this, speaker = true)
    }

    if (intent?.action == ACTION_START_CALL) {
      RivoTelecomBridge.startOutgoingCall(this)
    }

    val startTime = if (RivoAudioRouter.callStartTimeMs > 0L) {
      RivoAudioRouter.callStartTimeMs
    } else {
      System.currentTimeMillis()
    }
    val routeLabel = RivoAudioRouter.currentRouteLabel(this)
    val subtitle = "$routeLabel · Ongoing"

    val notification = buildCallNotification(startTime, subtitle)
    if (intent?.action == ACTION_UPDATE_CALL) {
      val manager = getSystemService(NotificationManager::class.java)
      manager.notify(VOICE_CALL_NOTIF_ID, notification)
      return START_STICKY
    }

    startForegroundSafely(notification, startTime, subtitle)
    return START_STICKY
  }

  private fun buildCallNotification(
    startTime: Long,
    subtitle: String,
    useCallStyle: Boolean = true
  ): Notification {
    val openIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      this.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    val openPending = if (openIntent != null) {
      PendingIntent.getActivity(
        this,
        1,
        openIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    } else null

    val endIntent = Intent(this, RivoVoiceCallService::class.java).apply {
      action = ACTION_END_CALL
    }
    val endPending = PendingIntent.getService(
      this,
      2,
      endIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val callerIcon = try {
      IconCompat.createWithResource(this, R.mipmap.ic_launcher)
    } catch (_: Exception) {
      null
    }
    val caller = Person.Builder()
      .setName("Rivo AI")
      .setImportant(true)
      .apply {
        if (callerIcon != null) setIcon(callerIcon)
      }
      .build()

    val builder = NotificationCompat.Builder(this, VOICE_CALL_CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_notification_rivo)
      .setContentTitle("Rivo AI")
      .setContentText(subtitle)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setShowWhen(true)
      .setWhen(startTime)
      .setUsesChronometer(true)
      .setChronometerCountDown(false)
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setColor(Color.parseColor("#16A34A"))
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .addPerson(caller)

    if (Build.VERSION.SDK_INT >= 36) {
      builder.extras.putBoolean("android.requestPromotedOngoing", true)
    }

    if (openPending != null) {
      builder.setContentIntent(openPending)
    }

    if (useCallStyle) {
      builder.setStyle(NotificationCompat.CallStyle.forOngoingCall(caller, endPending))
    } else {
      val largeIcon = try {
        BitmapFactory.decodeResource(resources, R.mipmap.ic_launcher)
      } catch (_: Exception) {
        null
      }
      if (largeIcon != null) builder.setLargeIcon(largeIcon)
      builder.addAction(0, "End call", endPending)
    }

    return builder.build()
  }

  private fun startForegroundSafely(notification: Notification, startTime: Long, subtitle: String) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val fullTypes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL or
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
      } else {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
      }
      try {
        ServiceCompat.startForeground(this, VOICE_CALL_NOTIF_ID, notification, fullTypes)
        Log.d(CALL_SERVICE_TAG, "Started foreground CallStyle service types=$fullTypes")
        return
      } catch (e: Exception) {
        Log.w(CALL_SERVICE_TAG, "Full CallStyle startForeground failed (${e.javaClass.simpleName}): ${e.message}")
      }

      val fallbackTypes =
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
      try {
        ServiceCompat.startForeground(this, VOICE_CALL_NOTIF_ID, notification, fallbackTypes)
        Log.d(CALL_SERVICE_TAG, "Started foreground CallStyle with mic+media fallback")
        return
      } catch (e: Exception) {
        Log.w(CALL_SERVICE_TAG, "CallStyle fallback failed (${e.javaClass.simpleName}): ${e.message}")
      }

      val plainNotification = buildCallNotification(startTime, subtitle, useCallStyle = false)
      ServiceCompat.startForeground(this, VOICE_CALL_NOTIF_ID, plainNotification, fallbackTypes)
      Log.d(CALL_SERVICE_TAG, "Started foreground plain call notification fallback")
    } else {
      startForeground(VOICE_CALL_NOTIF_ID, notification)
    }
  }

  private fun cleanupCall(notifyJs: Boolean) {
    RivoTelecomBridge.endActiveCall()
    RivoAudioRouter.exitCallAudio(this)
    if (notifyJs) {
      RivoVoiceCallModule.emitEndFromNotification()
    }
    try {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } catch (_: Exception) {
    }
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    cleanupCall(notifyJs = true)
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    if (RivoAudioRouter.isCallActive) {
      cleanupCall(notifyJs = false)
    }
    super.onDestroy()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(NotificationManager::class.java)
      try {
        manager.deleteNotificationChannel(LEGACY_VOICE_CALL_CHANNEL_ID)
      } catch (_: Exception) {
      }
      if (manager.getNotificationChannel(VOICE_CALL_CHANNEL_ID) == null) {
        val channel = NotificationChannel(
          VOICE_CALL_CHANNEL_ID,
          VOICE_CALL_CHANNEL_NAME,
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Ongoing Rivo AI voice call indicator"
          setSound(null, null)
          enableVibration(false)
          enableLights(false)
          setShowBadge(false)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(channel)
      }
    }
  }
}

class RivoVoiceCallModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {
  init {
    activeContext = reactContext
  }

  override fun getName(): String = "RivoVoiceCall"

  private fun setKeepScreenOn(enabled: Boolean) {
    val activity = reactContext.currentActivity ?: return
    activity.runOnUiThread {
      try {
        if (enabled) {
          activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
          activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
      } catch (_: Exception) {
      }
    }
  }

  @ReactMethod
  fun startCall(promise: Promise) {
    try {
      RivoAudioRouter.enterCallAudio(reactContext, speaker = true)
      setKeepScreenOn(true)
      val intent = Intent(reactContext, RivoVoiceCallService::class.java).apply {
        action = ACTION_START_CALL
      }
      ContextCompat.startForegroundService(reactContext, intent)
      promise.resolve(true)
    } catch (e: Exception) {
      Log.w(CALL_SERVICE_TAG, "startCall error: ${e.message}")
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun setSpeakerphone(enabled: Boolean, promise: Promise) {
    try {
      RivoAudioRouter.setSpeakerphone(reactContext, enabled)
      RivoTelecomBridge.setSpeaker(enabled)
      val intent = Intent(reactContext, RivoVoiceCallService::class.java).apply {
        action = ACTION_UPDATE_CALL
      }
      ContextCompat.startForegroundService(reactContext, intent)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun setMuted(muted: Boolean) {
    RivoTelecomBridge.setMuted(muted)
  }

  @ReactMethod
  fun stopCall(promise: Promise) {
    try {
      setKeepScreenOn(false)
      RivoTelecomBridge.endActiveCall()
      RivoAudioRouter.exitCallAudio(reactContext)
      val intent = Intent(reactContext, RivoVoiceCallService::class.java)
      reactContext.stopService(intent)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Int) {}

  override fun invalidate() {
    setKeepScreenOn(false)
    if (RivoAudioRouter.isCallActive) {
      RivoTelecomBridge.endActiveCall()
      RivoAudioRouter.exitCallAudio(reactContext)
      try {
        reactContext.stopService(Intent(reactContext, RivoVoiceCallService::class.java))
      } catch (_: Exception) {
      }
    }
    super.invalidate()
  }

  companion object {
    @Volatile
    private var activeContext: ReactApplicationContext? = null

    fun emitEndFromNotification() {
      val ctx = activeContext ?: return
      if (!ctx.hasActiveReactInstance()) return
      ctx
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit("rivoVoiceCallEnded", null)
    }
  }
}
