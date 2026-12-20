package com.rivoagent.v4

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

data class DownloadSnapshot(
  val status: String,
  val modelId: String,
  val url: String,
  val filename: String,
  val displayName: String,
  val bytesWritten: Long,
  val totalBytes: Long,
  val speedBps: Double,
  val filePath: String,
  val errorMessage: String
)

class ModelDownloadService : Service() {

  companion object {
    const val ACTION_START = "com.rivoagent.v4.ACTION_START_MODEL_DOWNLOAD"
    const val ACTION_PAUSE = "com.rivoagent.v4.ACTION_PAUSE_MODEL_DOWNLOAD"
    const val ACTION_CANCEL = "com.rivoagent.v4.ACTION_CANCEL_MODEL_DOWNLOAD"

    const val EXTRA_MODEL_ID = "modelId"
    const val EXTRA_URL = "url"
    const val EXTRA_FILENAME = "filename"
    const val EXTRA_DISPLAY_NAME = "displayName"
    const val EXTRA_ICON_KEY = "iconKey"

    private const val PREFS_NAME = "rivo_model_download_state"
    private const val CHANNEL_ID = "rivo_model_downloads_live"
    private const val NOTIF_ID = 42091

    @Volatile
    var progressListener: ((DownloadSnapshot) -> Unit)? = null

    private val pauseFlags = ConcurrentHashMap<String, AtomicBoolean>()
    private val cancelFlags = ConcurrentHashMap<String, AtomicBoolean>()
    private val runningThreads = ConcurrentHashMap<String, Boolean>()
    private val iconCache = ConcurrentHashMap<String, Bitmap>()

    fun saveSnapshot(context: Context, snap: DownloadSnapshot) {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      prefs.edit()
        .putString("status", snap.status)
        .putString("modelId", snap.modelId)
        .putString("url", snap.url)
        .putString("filename", snap.filename)
        .putString("displayName", snap.displayName)
        .putLong("bytesWritten", snap.bytesWritten)
        .putLong("totalBytes", snap.totalBytes)
        .putString("filePath", snap.filePath)
        .putString("errorMessage", snap.errorMessage)
        .apply()
    }

    fun clearSnapshot(context: Context) {
      context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
    }

    fun readSnapshot(context: Context, requestedModelId: String?): DownloadSnapshot {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val savedId = prefs.getString("modelId", "") ?: ""
      if (!requestedModelId.isNullOrBlank() && savedId.isNotBlank() && savedId != requestedModelId) {
        return DownloadSnapshot("idle", requestedModelId, "", "", "", 0L, -1L, 0.0, "", "")
      }
      val status = prefs.getString("status", "idle") ?: "idle"
      val url = prefs.getString("url", "") ?: ""
      val filename = prefs.getString("filename", "") ?: ""
      val displayName = prefs.getString("displayName", "") ?: ""
      val savedTotal = prefs.getLong("totalBytes", -1L)
      val savedPath = prefs.getString("filePath", "") ?: ""
      val errorMsg = prefs.getString("errorMessage", "") ?: ""

      val modelsDir = File(context.filesDir, "models")
      val safeName = if (filename.isNotBlank()) File(filename).name else ""
      val partFile = if (safeName.isNotBlank()) File(modelsDir, "$safeName.part") else null
      val targetFile = if (safeName.isNotBlank()) File(modelsDir, safeName) else null

      val liveBytes = when {
        status == "done" && targetFile != null && targetFile.exists() -> targetFile.length()
        partFile != null && partFile.exists() -> partFile.length()
        else -> prefs.getLong("bytesWritten", 0L)
      }

      val resolvedStatus = when {
        status == "done" && targetFile != null && targetFile.exists() -> "done"
        status == "downloading" && runningThreads[savedId] == true -> "downloading"
        status == "downloading" && partFile != null && partFile.exists() -> "paused"
        else -> status
      }

      return DownloadSnapshot(
        status = resolvedStatus,
        modelId = savedId,
        url = url,
        filename = filename,
        displayName = displayName,
        bytesWritten = liveBytes,
        totalBytes = savedTotal,
        speedBps = 0.0,
        filePath = if (targetFile != null && targetFile.exists()) targetFile.absolutePath else savedPath,
        errorMessage = errorMsg
      )
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    ensureChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val action = intent?.action ?: return START_NOT_STICKY
    val modelId = intent.getStringExtra(EXTRA_MODEL_ID) ?: ""

    when (action) {
      ACTION_PAUSE -> {
        if (modelId.isNotBlank()) {
          pauseFlags[modelId]?.set(true)
        }
        return START_NOT_STICKY
      }
      ACTION_CANCEL -> {
        if (modelId.isNotBlank()) {
          cancelFlags[modelId]?.set(true)
          if (runningThreads[modelId] != true) {
            val snap = readSnapshot(this, modelId)
            if (snap.filename.isNotBlank()) {
              val safeName = File(snap.filename).name
              File(File(filesDir, "models"), "$safeName.part").delete()
            }
            clearSnapshot(this)
            val cancelledSnap = DownloadSnapshot("cancelled", modelId, "", snap.filename, snap.displayName, 0L, -1L, 0.0, "", "")
            progressListener?.invoke(cancelledSnap)
            stopSelfCleanly()
          }
        }
        return START_NOT_STICKY
      }
      ACTION_START -> {
        val url = intent.getStringExtra(EXTRA_URL) ?: return START_NOT_STICKY
        val filename = intent.getStringExtra(EXTRA_FILENAME) ?: "$modelId.gguf"
        val displayName = intent.getStringExtra(EXTRA_DISPLAY_NAME) ?: filename
        val iconKey = intent.getStringExtra(EXTRA_ICON_KEY) ?: "huggingface"
        if (modelId.isBlank() || runningThreads[modelId] == true) {
          return START_NOT_STICKY
        }
        val iconBitmap = loadModelBitmap(iconKey)
        startForegroundCompat(
          buildNotification(displayName, "Connecting to Hugging Face…", 0, true, true, iconBitmap)
        )
        startWorker(modelId, url, filename, displayName, iconKey, iconBitmap)
      }
    }
    return START_NOT_STICKY
  }

  private fun startForegroundCompat(notification: Notification) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      startForeground(NOTIF_ID, notification)
    }
  }

  private fun stopSelfCleanly() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    stopSelf()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (manager.getNotificationChannel(CHANNEL_ID) == null) {
        val channel = NotificationChannel(
          CHANNEL_ID,
          "Live Model Downloads",
          NotificationManager.IMPORTANCE_DEFAULT
        )
        channel.description = "Live AI model download progress"
        channel.setSound(null, null)
        channel.enableVibration(false)
        channel.enableLights(false)
        manager.createNotificationChannel(channel)
      }
    }
  }

  private fun loadModelBitmap(iconKey: String): Bitmap? {
    iconCache[iconKey]?.let { return it }
    val assetName = when (iconKey.lowercase()) {
      "google" -> "model-logos/google.webp"
      "meta" -> "model-logos/meta.png"
      "mistral" -> "model-logos/mistral.png"
      "qwen" -> "model-logos/qwen.png"
      "deepseek" -> "model-logos/deepseek.png"
      "microsoft" -> "model-logos/microsoft.png"
      "voice" -> "model-logos/voice.png"
      "vision" -> "model-logos/vision.png"
      else -> "model-logos/huggingface.png"
    }
    return try {
      val decoded = assets.open(assetName).use { BitmapFactory.decodeStream(it) } ?: return null
      val size = 128
      val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(out)
      val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
      canvas.drawRoundRect(RectF(0f, 0f, size.toFloat(), size.toFloat()), 28f, 28f, bgPaint)
      val pad = 18f
      val dst = RectF(pad, pad, size - pad, size - pad)
      canvas.drawBitmap(decoded, null, dst, Paint(Paint.FILTER_BITMAP_FLAG))
      decoded.recycle()
      iconCache[iconKey] = out
      out
    } catch (_: Exception) {
      null
    }
  }

  private fun formatBytesCompact(bytes: Long): String {
    if (bytes <= 0L) return "0 MB"
    val mb = bytes / (1024.0 * 1024.0)
    return if (mb >= 1024.0) {
      String.format("%.2f GB", mb / 1024.0)
    } else {
      String.format("%d MB", kotlin.math.round(mb).toInt())
    }
  }

  private fun buildNotification(
    title: String,
    text: String,
    percent: Int,
    indeterminate: Boolean,
    ongoing: Boolean,
    largeIcon: Bitmap?
  ): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val pendingIntent = if (launchIntent != null) {
      PendingIntent.getActivity(
        this,
        0,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    } else {
      null
    }

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle(title)
      .setContentText(text)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setLargeIcon(largeIcon)
      .setOnlyAlertOnce(true)
      .setOngoing(ongoing)
      .setProgress(100, percent.coerceIn(0, 100), indeterminate)
      .apply {
        if (pendingIntent != null) setContentIntent(pendingIntent)
      }
      .build()
  }

  private fun updateNotification(
    title: String,
    text: String,
    percent: Int,
    indeterminate: Boolean,
    ongoing: Boolean,
    largeIcon: Bitmap?
  ) {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.notify(NOTIF_ID, buildNotification(title, text, percent, indeterminate, ongoing, largeIcon))
  }

  private fun openConnectionFollowingRedirects(initialUrl: String, rangeOffset: Long): HttpURLConnection {
    var currentUrl = initialUrl
    var redirects = 0
    while (redirects < 10) {
      val url = URL(currentUrl)
      val conn = (url.openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = false
        connectTimeout = 20000
        readTimeout = 30000
        requestMethod = "GET"
        setRequestProperty("User-Agent", "RivoAgent/1.0")
        if (rangeOffset > 0L) {
          setRequestProperty("Range", "bytes=$rangeOffset-")
        }
      }
      val code = conn.responseCode
      if (
        code == HttpURLConnection.HTTP_MOVED_PERM ||
        code == HttpURLConnection.HTTP_MOVED_TEMP ||
        code == HttpURLConnection.HTTP_SEE_OTHER ||
        code == 307 ||
        code == 308
      ) {
        val location = conn.getHeaderField("Location")
        conn.disconnect()
        if (location.isNullOrBlank()) {
          throw IllegalStateException("Redirect without Location header ($code)")
        }
        currentUrl = URL(url, location).toString()
        redirects++
        continue
      }
      return conn
    }
    throw IllegalStateException("Too many redirects while downloading model")
  }

  private fun parseTotalFromContentRange(contentRange: String?): Long {
    if (contentRange.isNullOrBlank()) return -1L
    val slashIdx = contentRange.lastIndexOf('/')
    if (slashIdx == -1 || slashIdx >= contentRange.length - 1) return -1L
    return contentRange.substring(slashIdx + 1).trim().toLongOrNull() ?: -1L
  }

  private fun startWorker(
    modelId: String,
    url: String,
    filename: String,
    displayName: String,
    iconKey: String,
    iconBitmap: Bitmap?
  ) {
    val pauseFlag = AtomicBoolean(false)
    val cancelFlag = AtomicBoolean(false)
    pauseFlags[modelId] = pauseFlag
    cancelFlags[modelId] = cancelFlag
    runningThreads[modelId] = true

    Thread {
      val safeName = File(filename).name.ifBlank { "$modelId.gguf" }
      val modelsDir = File(filesDir, "models").apply { mkdirs() }
      val targetFile = File(modelsDir, safeName)
      val partFile = File(modelsDir, "$safeName.part")
      var conn: HttpURLConnection? = null
      var bytesWritten = if (partFile.exists()) partFile.length() else 0L
      var totalBytes = -1L

      try {
        conn = openConnectionFollowingRedirects(url, bytesWritten)
        val status = conn.responseCode

        if (status == 416 && partFile.exists() && partFile.length() > 0L) {
          conn.disconnect()
          partFile.delete()
          bytesWritten = 0L
          conn = openConnectionFollowingRedirects(url, 0L)
        }

        val finalStatus = conn.responseCode
        if (finalStatus !in 200..299 && finalStatus != 206) {
          throw IllegalStateException("HTTP $finalStatus while downloading model")
        }

        val isResume = finalStatus == 206 && bytesWritten > 0L
        val contentLength = conn.contentLengthLong.let { len ->
          if (len > 0L) len else conn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
        }

        totalBytes = if (isResume) {
          val fromRange = parseTotalFromContentRange(conn.getHeaderField("Content-Range"))
          if (fromRange > 0L) fromRange else if (contentLength > 0L) bytesWritten + contentLength else -1L
        } else {
          bytesWritten = 0L
          contentLength
        }

        val startSnap = DownloadSnapshot("downloading", modelId, url, safeName, displayName, bytesWritten, totalBytes, 0.0, "", "")
        saveSnapshot(this, startSnap)
        progressListener?.invoke(startSnap)

        val buffer = ByteArray(65536)
        var lastEmitTime = System.currentTimeMillis()
        var lastEmitBytes = bytesWritten

        BufferedInputStream(conn.inputStream, 65536).use { input ->
          FileOutputStream(partFile, isResume).use { output ->
            while (true) {
              if (cancelFlag.get() || pauseFlag.get()) {
                break
              }
              val read = input.read(buffer)
              if (read == -1) break
              output.write(buffer, 0, read)
              bytesWritten += read

              val now = System.currentTimeMillis()
              val elapsedMs = now - lastEmitTime
              if (elapsedMs >= 200L) {
                val deltaBytes = bytesWritten - lastEmitBytes
                val speedBps = if (elapsedMs > 0L) (deltaBytes * 1000.0) / elapsedMs else 0.0
                val pct = if (totalBytes > 0L) ((bytesWritten * 100L) / totalBytes).toInt() else 0
                val speedMb = speedBps / (1024.0 * 1024.0)
                val progressText = if (totalBytes > 0L) {
                  String.format(
                    "%d%% · %.1f MB/s · %s / %s",
                    pct,
                    speedMb,
                    formatBytesCompact(bytesWritten),
                    formatBytesCompact(totalBytes)
                  )
                } else {
                  String.format("%s · %.1f MB/s", formatBytesCompact(bytesWritten), speedMb)
                }
                val snap = DownloadSnapshot("downloading", modelId, url, safeName, displayName, bytesWritten, totalBytes, speedBps, "", "")
                saveSnapshot(this, snap)
                progressListener?.invoke(snap)
                updateNotification(displayName, progressText, pct, totalBytes <= 0L, true, iconBitmap)
                lastEmitTime = now
                lastEmitBytes = bytesWritten
              }
            }
            output.flush()
          }
        }

        if (cancelFlag.get()) {
          partFile.delete()
          clearSnapshot(this)
          progressListener?.invoke(DownloadSnapshot("cancelled", modelId, url, safeName, displayName, 0L, -1L, 0.0, "", ""))
          stopSelfCleanly()
          return@Thread
        }

        if (pauseFlag.get()) {
          val pausedSnap = DownloadSnapshot("paused", modelId, url, safeName, displayName, bytesWritten, totalBytes, 0.0, "", "")
          saveSnapshot(this, pausedSnap)
          progressListener?.invoke(pausedSnap)
          val pct = if (totalBytes > 0L) ((bytesWritten * 100L) / totalBytes).toInt() else 0
          val pausedText = if (totalBytes > 0L) {
            "Paused at $pct% · ${formatBytesCompact(bytesWritten)} / ${formatBytesCompact(totalBytes)}"
          } else {
            "Paused · ${formatBytesCompact(bytesWritten)} cached"
          }
          updateNotification(displayName, pausedText, pct, false, false, iconBitmap)
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_DETACH)
          } else {
            @Suppress("DEPRECATION")
            stopForeground(false)
          }
          stopSelf()
          return@Thread
        }

        if (targetFile.exists()) {
          targetFile.delete()
        }
        if (!partFile.renameTo(targetFile)) {
          partFile.copyTo(targetFile, overwrite = true)
          partFile.delete()
        }

        val finalSize = targetFile.length()
        val doneTotal = if (totalBytes > 0L) totalBytes else finalSize
        val doneSnap = DownloadSnapshot("done", modelId, url, safeName, displayName, finalSize, doneTotal, 0.0, targetFile.absolutePath, "")
        saveSnapshot(this, doneSnap)
        progressListener?.invoke(doneSnap)
        updateNotification(
          displayName,
          "Model ready offline · ${formatBytesCompact(finalSize)}",
          100,
          false,
          false,
          iconBitmap
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
          stopForeground(STOP_FOREGROUND_DETACH)
        } else {
          @Suppress("DEPRECATION")
          stopForeground(false)
        }
        stopSelf()
      } catch (e: Exception) {
        val raw = e.message ?: "Download failed"
        val pausedSnap = DownloadSnapshot("error", modelId, url, safeName, displayName, bytesWritten, totalBytes, 0.0, "", raw)
        saveSnapshot(this, pausedSnap)
        progressListener?.invoke(pausedSnap)
        stopSelfCleanly()
      } finally {
        conn?.disconnect()
        runningThreads.remove(modelId)
        pauseFlags.remove(modelId)
        cancelFlags.remove(modelId)
      }
    }.start()
  }
}
