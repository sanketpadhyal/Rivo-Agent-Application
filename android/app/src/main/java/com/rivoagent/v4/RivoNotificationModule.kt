package com.rivoagent.v4

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import kotlin.math.abs

private const val CHANNEL_ID = "rivo_ai_updates"
private const val CHANNEL_NAME = "Rivo AI"
private const val PREFS_NAME = "rivo_notif_prefs"
private const val KEY_ENABLED = "enabled"
private const val KEY_INTERVAL_MIN = "interval_min"
private const val KEY_QUEUE_JSON = "queue_json"
private const val KEY_INTERESTS = "interests_csv"
private const val KEY_USER_NAME = "user_name"
private const val KEY_LAST_BODY = "last_body"
private const val ALARM_REQUEST_CODE = 49102

internal object RivoNotificationHelper {
  fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = context.getSystemService(NotificationManager::class.java)
      if (manager.getNotificationChannel(CHANNEL_ID) == null) {
        val channel = NotificationChannel(
          CHANNEL_ID,
          CHANNEL_NAME,
          NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
          description = "Fresh ideas, prompts, and updates from Rivo AI"
        }
        manager.createNotificationChannel(channel)
      }
    }
  }

  fun canPost(context: Context): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val granted = ContextCompat.checkSelfPermission(
        context,
        android.Manifest.permission.POST_NOTIFICATIONS
      ) == PackageManager.PERMISSION_GRANTED
      if (!granted) return false
    }
    return NotificationManagerCompat.from(context).areNotificationsEnabled()
  }

  fun postNotification(context: Context, title: String, body: String, prompt: String?) {
    if (!canPost(context)) return
    ensureChannel(context)

    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
      if (!prompt.isNullOrBlank()) {
        putExtra("rivo_notif_prompt", prompt)
      }
    }

    val pendingIntent = if (launchIntent != null) {
      PendingIntent.getActivity(
        context,
        abs((System.currentTimeMillis() % 100000).toInt()),
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    } else null

    val largeIcon = BitmapFactory.decodeResource(context.resources, R.mipmap.ic_launcher)
    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_notification_rivo)
      .setLargeIcon(largeIcon)
      .setContentTitle(title.ifBlank { "Rivo AI" })
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setAutoCancel(true)

    if (pendingIntent != null) {
      builder.setContentIntent(pendingIntent)
    }

    val notifId = (System.currentTimeMillis() and 0x7FFFFFFF).toInt()
    NotificationManagerCompat.from(context).notify(notifId, builder.build())
  }

  fun scheduleNextAlarm(context: Context, intervalMinutes: Int) {
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val intent = Intent(context, RivoNotificationReceiver::class.java)
    val pending = PendingIntent.getBroadcast(
      context,
      ALARM_REQUEST_CODE,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val safeMinutes = intervalMinutes.coerceAtLeast(30)
    val jitterMs = ((System.currentTimeMillis() % 19) * 60_000L)
    val triggerAt = System.currentTimeMillis() + (safeMinutes * 60_000L) + jitterMs

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
    } else {
      alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAt, pending)
    }
  }

  fun cancelAlarm(context: Context) {
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val intent = Intent(context, RivoNotificationReceiver::class.java)
    val pending = PendingIntent.getBroadcast(
      context,
      ALARM_REQUEST_CODE,
      intent,
      PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
    )
    if (pending != null) {
      alarmManager.cancel(pending)
      pending.cancel()
    }
  }
}

class RivoNotificationReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    if (!prefs.getBoolean(KEY_ENABLED, true)) {
      RivoNotificationHelper.cancelAlarm(context)
      return
    }

    var title = "Rivo AI"
    var body: String? = null
    var prompt: String? = null

    val queueRaw = prefs.getString(KEY_QUEUE_JSON, "[]") ?: "[]"
    try {
      val arr = JSONArray(queueRaw)
      if (arr.length() > 0) {
        val first = arr.optJSONObject(0)
        if (first != null) {
          title = first.optString("title", "Rivo AI").ifBlank { "Rivo AI" }
          body = first.optString("body", "").ifBlank { null }
          prompt = first.optString("prompt", "").ifBlank { null }
        }
        val remaining = JSONArray()
        for (i in 1 until arr.length()) {
          remaining.put(arr.get(i))
        }
        prefs.edit().putString(KEY_QUEUE_JSON, remaining.toString()).apply()
      }
    } catch (_: Exception) {
    }

    if (body == null) {
      val interests = (prefs.getString(KEY_INTERESTS, "") ?: "")
        .split(",")
        .map { it.trim() }
        .filter { it.isNotEmpty() }
      val userName = (prefs.getString(KEY_USER_NAME, "") ?: "").trim()
      val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
      val dayIdx = Calendar.getInstance().get(Calendar.DAY_OF_YEAR)
      val topic = if (interests.isNotEmpty()) {
        interests[abs((dayIdx + hour) % interests.size)]
      } else {
        "something new"
      }
      val greeting = when {
        hour < 12 -> "Morning spark"
        hour < 17 -> "Quick idea"
        hour < 21 -> "Evening explore"
        else -> "Late-night thought"
      }
      val prefix = if (userName.isNotEmpty()) "$greeting, $userName:" else "$greeting:"
      val angles = listOf(
        "$prefix Want a quick 4-question quiz on $topic?",
        "$prefix Ask me to generate an HD visual inspired by $topic.",
        "$prefix Let's explore a fresh angle on $topic offline.",
        "$prefix Ready to brainstorm your next $topic idea?"
      )
      val lastBody = prefs.getString(KEY_LAST_BODY, "") ?: ""
      val idx = abs((System.currentTimeMillis() / 60_000L).toInt()) % angles.size
      body = angles[idx]
      if (body == lastBody && angles.size > 1) {
        body = angles[(idx + 1) % angles.size]
      }
      prompt = "Give me a fresh insight or quiz about $topic."
    }

    prefs.edit().putString(KEY_LAST_BODY, body).apply()
    RivoNotificationHelper.postNotification(context, title, body, prompt)

    val intervalMin = prefs.getInt(KEY_INTERVAL_MIN, 240)
    RivoNotificationHelper.scheduleNextAlarm(context, intervalMin)
  }
}

class RivoNotificationsModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "RivoNotifications"

  @ReactMethod
  fun showNow(title: String, body: String, prompt: String?, promise: Promise) {
    try {
      RivoNotificationHelper.postNotification(reactContext, title, body, prompt)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("NOTIF_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun syncSchedule(
    enabled: Boolean,
    intervalMinutes: Int,
    queueJson: String,
    interestsCsv: String,
    userName: String,
    promise: Promise
  ) {
    try {
      val prefs = reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      prefs.edit()
        .putBoolean(KEY_ENABLED, enabled)
        .putInt(KEY_INTERVAL_MIN, intervalMinutes.coerceAtLeast(30))
        .putString(KEY_QUEUE_JSON, queueJson)
        .putString(KEY_INTERESTS, interestsCsv)
        .putString(KEY_USER_NAME, userName)
        .apply()

      if (enabled) {
        RivoNotificationHelper.ensureChannel(reactContext)
        RivoNotificationHelper.scheduleNextAlarm(reactContext, intervalMinutes)
      } else {
        RivoNotificationHelper.cancelAlarm(reactContext)
      }
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("NOTIF_SYNC_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun cancelAll(promise: Promise) {
    try {
      RivoNotificationHelper.cancelAlarm(reactContext)
      NotificationManagerCompat.from(reactContext).cancelAll()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("NOTIF_CANCEL_ERROR", e.message, e)
    }
  }
}
