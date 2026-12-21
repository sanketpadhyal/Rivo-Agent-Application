package com.rivoagent.v4

import android.content.Intent
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File

class ModelDownloaderModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  init {
    ModelDownloadService.progressListener = { snap ->
      emitSnapshot(snap)
    }
  }

  override fun getName(): String = "RivoModelDownloader"

  private fun snapshotToMap(snap: DownloadSnapshot) =
    Arguments.createMap().apply {
      putString("status", snap.status)
      putString("modelId", snap.modelId)
      putString("url", snap.url)
      putString("filename", snap.filename)
      putString("displayName", snap.displayName)
      putDouble("bytesWritten", snap.bytesWritten.toDouble())
      putDouble("totalBytes", snap.totalBytes.toDouble())
      putDouble("speedBps", snap.speedBps)
      putString("filePath", snap.filePath)
      putString("errorMessage", snap.errorMessage)
    }

  private fun emitSnapshot(snap: DownloadSnapshot) {
    if (!reactContext.hasActiveReactInstance()) return
    reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit("RivoModelDownloadProgress", snapshotToMap(snap))
  }

  @ReactMethod
  fun startDownload(
    modelId: String,
    url: String,
    filename: String,
    displayName: String,
    iconKey: String,
    promise: Promise
  ) {
    try {
      val intent = Intent(reactContext, ModelDownloadService::class.java).apply {
        action = ModelDownloadService.ACTION_START
        putExtra(ModelDownloadService.EXTRA_MODEL_ID, modelId)
        putExtra(ModelDownloadService.EXTRA_URL, url)
        putExtra(ModelDownloadService.EXTRA_FILENAME, filename)
        putExtra(ModelDownloadService.EXTRA_DISPLAY_NAME, displayName)
        putExtra(ModelDownloadService.EXTRA_ICON_KEY, iconKey)
      }
      ContextCompat.startForegroundService(reactContext, intent)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("DOWNLOAD_START_ERROR", e.message ?: "Unable to start download service", e)
    }
  }

  @ReactMethod
  fun pauseDownload(modelId: String, promise: Promise) {
    try {
      val intent = Intent(reactContext, ModelDownloadService::class.java).apply {
        action = ModelDownloadService.ACTION_PAUSE
        putExtra(ModelDownloadService.EXTRA_MODEL_ID, modelId)
      }
      reactContext.startService(intent)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun cancelDownload(modelId: String, promise: Promise) {
    try {
      val intent = Intent(reactContext, ModelDownloadService::class.java).apply {
        action = ModelDownloadService.ACTION_CANCEL
        putExtra(ModelDownloadService.EXTRA_MODEL_ID, modelId)
      }
      reactContext.startService(intent)
      promise.resolve(true)
    } catch (e: Exception) {
      ModelDownloadService.clearSnapshot(reactContext)
      promise.resolve(true)
    }
  }

  @ReactMethod
  fun getDownloadState(modelId: String?, promise: Promise) {
    val snap = ModelDownloadService.readSnapshot(reactContext, modelId)
    promise.resolve(snapshotToMap(snap))
  }

  @ReactMethod
  fun clearDownloadState(promise: Promise) {
    ModelDownloadService.clearSnapshot(reactContext)
    promise.resolve(true)
  }

  @ReactMethod
  fun deleteModel(filename: String, promise: Promise) {
    try {
      val safeName = File(filename).name
      if (safeName.isNotBlank()) {
        val modelsDir = File(reactContext.filesDir, "models")
        File(modelsDir, safeName).delete()
        File(modelsDir, "$safeName.part").delete()
        val snap = ModelDownloadService.readSnapshot(reactContext, null)
        if (snap.filename == safeName) {
          ModelDownloadService.clearSnapshot(reactContext)
        }
      }
      promise.resolve(true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun isDownloaded(filename: String, expectedBytes: Double, promise: Promise) {
    val safeName = File(filename).name
    val modelsDir = File(reactContext.filesDir, "models")
    val file = File(modelsDir, safeName)
    val size = if (file.exists()) file.length() else 0L
    val exists = file.exists() && size > 0L && (expectedBytes <= 0.0 || size >= expectedBytes * 0.98)
    val map = Arguments.createMap().apply {
      putBoolean("exists", exists)
      putString("filePath", file.absolutePath)
      putDouble("sizeBytes", size.toDouble())
    }
    promise.resolve(map)
  }

  @ReactMethod
  fun getModelsDir(promise: Promise) {
    val modelsDir = File(reactContext.filesDir, "models").apply { mkdirs() }
    promise.resolve(modelsDir.absolutePath)
  }

  @ReactMethod
  fun addListener(eventName: String) {
  }

  @ReactMethod
  fun removeListeners(count: Int) {
  }
}
