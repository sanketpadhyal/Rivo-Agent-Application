package com.rivoagent.v4

import android.graphics.Bitmap
import android.graphics.Color
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max
import kotlin.math.roundToInt

class RivoImageGenModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

  companion object {
    private var nativeLoaded = false
    init {
      try {
        System.loadLibrary("rivosd")
        nativeLoaded = true
      } catch (_: Throwable) {
        nativeLoaded = false
      }
    }
  }

  private val executor = Executors.newSingleThreadExecutor()
  private val running = AtomicBoolean(false)

  override fun getName(): String = "RivoImageGen"

  interface ProgressCallback {
    fun onProgress(step: Int, totalSteps: Int, stepSeconds: Float)
  }

  private external fun nativeGenerateRgb(
    modelPath: String,
    prompt: String,
    negativePrompt: String,
    steps: Int,
    width: Int,
    height: Int,
    cfgScale: Float,
    seed: Long,
    nThreads: Int,
    callback: ProgressCallback
  ): ByteArray?

  private external fun nativeCancel()

  private external fun nativeGetLastError(): String

  @ReactMethod
  fun addListener(eventName: String) {
  }

  @ReactMethod
  fun removeListeners(count: Int) {
  }

  @ReactMethod
  fun cancelGeneration(promise: Promise) {
    if (nativeLoaded) {
      try {
        nativeCancel()
      } catch (_: Throwable) {
      }
    }
    promise.resolve(true)
  }

  @ReactMethod
  fun generateImage(options: ReadableMap, promise: Promise) {
    if (!nativeLoaded) {
      promise.reject("E_RUNTIME", "Native library librivosd.so failed to load.")
      return
    }
    if (!running.compareAndSet(false, true)) {
      promise.reject("E_BUSY", "Another image is already generating.")
      return
    }

    val rawModelPath = options.getString("modelPath") ?: ""
    val modelPath = rawModelPath.removePrefix("file://")
    val prompt = options.getString("prompt") ?: ""
    val negativePrompt = if (options.hasKey("negativePrompt")) {
      options.getString("negativePrompt") ?: ""
    } else {
      ""
    }
    val steps = if (options.hasKey("steps")) options.getInt("steps") else 20
    val width = if (options.hasKey("width")) options.getInt("width") else 512
    val height = if (options.hasKey("height")) options.getInt("height") else 512
    val cfgScale = if (options.hasKey("cfgScale")) options.getDouble("cfgScale").toFloat() else 7.0f
    val seed = if (options.hasKey("seed")) options.getDouble("seed").toLong() else -1L
    val cpuCores = max(2, Runtime.getRuntime().availableProcessors() - 1)

    executor.execute {
      val startMs = System.currentTimeMillis()
      try {
        var avgStepSec = 2.4f
        val cb = object : ProgressCallback {
          override fun onProgress(step: Int, totalSteps: Int, stepSeconds: Float) {
            if (stepSeconds > 0.05f) {
              avgStepSec = stepSeconds
            } else if (step > 0) {
              val elapsedSec = (System.currentTimeMillis() - startMs) / 1000.0f
              avgStepSec = max(0.3f, elapsedSec / step.toFloat())
            }
            val total = if (totalSteps > 0) totalSteps else steps
            val remaining = max(0, total - step)
            val etaSec = (remaining * avgStepSec).roundToInt()
            val payload = Arguments.createMap().apply {
              putInt("step", step)
              putInt("totalSteps", total)
              putInt("etaSec", etaSec)
            }
            try {
              reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("RivoImageGenProgress", payload)
            } catch (_: Throwable) {
            }
          }
        }

        val packed = nativeGenerateRgb(
          modelPath = modelPath,
          prompt = prompt,
          negativePrompt = negativePrompt,
          steps = steps,
          width = width,
          height = height,
          cfgScale = cfgScale,
          seed = seed,
          nThreads = cpuCores,
          callback = cb
        )

        if (packed == null || packed.size <= 8) {
          val err = nativeGetLastError().ifBlank { "Image generation failed." }
          if (err == "CANCELLED") {
            promise.reject("E_CANCELLED", "Generation cancelled.")
          } else {
            promise.reject("E_GEN", err)
          }
          return@execute
        }

        val header = ByteBuffer.wrap(packed, 0, 8).order(ByteOrder.LITTLE_ENDIAN)
        val outW = header.int
        val outH = header.int
        val expected = 8 + outW * outH * 3
        if (outW <= 0 || outH <= 0 || packed.size < expected) {
          promise.reject("E_OUTPUT", "Invalid output image dimensions.")
          return@execute
        }

        val pixels = IntArray(outW * outH)
        var src = 8
        for (i in pixels.indices) {
          val r = packed[src].toInt() and 0xFF
          val g = packed[src + 1].toInt() and 0xFF
          val b = packed[src + 2].toInt() and 0xFF
          pixels[i] = Color.rgb(r, g, b)
          src += 3
        }

        val bitmap = Bitmap.createBitmap(pixels, outW, outH, Bitmap.Config.ARGB_8888)
        val outDir = File(reactContext.filesDir, "generated_images")
        if (!outDir.exists()) outDir.mkdirs()
        val outFile = File(outDir, "rivo_${System.currentTimeMillis()}.png")
        FileOutputStream(outFile).use { fos ->
          bitmap.compress(Bitmap.CompressFormat.PNG, 95, fos)
        }
        bitmap.recycle()

        val result = Arguments.createMap().apply {
          putString("filePath", outFile.absolutePath)
          putString("uri", "file://${outFile.absolutePath}")
          putDouble("elapsedMs", (System.currentTimeMillis() - startMs).toDouble())
        }
        promise.resolve(result)
      } catch (t: Throwable) {
        promise.reject("E_EXCEPTION", t.message ?: "Image generation failed.")
      } finally {
        running.set(false)
      }
    }
  }
}
