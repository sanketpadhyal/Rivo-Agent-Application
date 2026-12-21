package com.rivoagent.v4

import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentUris
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.core.app.NotificationCompat
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.zip.InflaterInputStream
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class MediaLibraryModule(
  private val context: ReactApplicationContext
) : ReactContextBaseJavaModule(context) {
  private var pendingPromise: Promise? = null
  private var pendingKind: String = "image"
  private var pendingMax: Int = 3
  private var pendingCameraUri: Uri? = null

  private val activityListener = object : BaseActivityEventListener() {
    override fun onActivityResult(
      activity: Activity,
      requestCode: Int,
      resultCode: Int,
      data: Intent?
    ) {
      if (requestCode == REQ_CAPTURE_CAMERA) {
        val promise = pendingPromise ?: return
        val camUri = pendingCameraUri
        pendingPromise = null
        pendingCameraUri = null
        if (resultCode != Activity.RESULT_OK || camUri == null) {
          if (camUri != null) {
            try {
              context.contentResolver.delete(camUri, null, null)
            } catch (_: Exception) {
            }
          }
          promise.resolve(null)
          return
        }
        try {
          val map = buildAttachmentMap(camUri, "image")
          promise.resolve(map)
        } catch (err: Exception) {
          promise.reject("CAMERA_CAPTURE_ERROR", err.message, err)
        }
        return
      }
      if (requestCode != REQ_PICK_IMAGES && requestCode != REQ_PICK_FILES) return
      val promise = pendingPromise ?: return
      pendingPromise = null
      if (resultCode != Activity.RESULT_OK || data == null) {
        promise.resolve(Arguments.createArray())
        return
      }
      try {
        val uris = mutableListOf<Uri>()
        val clip = data.clipData
        if (clip != null) {
          val count = minOf(clip.itemCount, pendingMax)
          for (i in 0 until count) {
            clip.getItemAt(i).uri?.let { uris.add(it) }
          }
        } else {
          data.data?.let { uris.add(it) }
        }
        val out = Arguments.createArray()
        for (uri in uris) {
          try {
            val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION
            context.contentResolver.takePersistableUriPermission(uri, flags)
          } catch (_: Exception) {
          }
          val map = buildAttachmentMap(uri, pendingKind)
          out.pushMap(map)
        }
        promise.resolve(out)
      } catch (err: Exception) {
        promise.reject("MEDIA_PICK_ERROR", err.message, err)
      }
    }
  }

  init {
    context.addActivityEventListener(activityListener)
  }

  override fun getName(): String = "RivoMediaLibrary"

  private fun buildAttachmentMap(uri: Uri, defaultKind: String): com.facebook.react.bridge.WritableMap {
    val resolver = context.contentResolver
    var displayName = "attachment"
    var sizeBytes = 0L
    val mime = resolver.getType(uri) ?: if (defaultKind == "image") "image/jpeg" else "application/octet-stream"
    try {
      resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
        if (c.moveToFirst()) {
          val nIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          val sIdx = c.getColumnIndex(OpenableColumns.SIZE)
          if (nIdx >= 0 && !c.isNull(nIdx)) displayName = c.getString(nIdx)
          if (sIdx >= 0 && !c.isNull(sIdx)) sizeBytes = c.getLong(sIdx)
        }
      }
    } catch (_: Exception) {
    }
    val kind = when {
      mime.startsWith("image/") -> "image"
      mime == "application/pdf" || displayName.lowercase().endsWith(".pdf") -> "pdf"
      else -> "file"
    }
    val map = Arguments.createMap()
    map.putString("id", "pick-${uri.hashCode()}-${System.currentTimeMillis()}")
    map.putString("kind", kind)
    map.putString("name", displayName)
    map.putString("uri", uri.toString())
    map.putString("mimeType", mime)
    map.putDouble("addedAt", System.currentTimeMillis().toDouble())
    if (sizeBytes > 0L) {
      val kb = sizeBytes / 1024.0
      val label = if (kb >= 1024.0) String.format("%.1f MB", kb / 1024.0) else String.format("%.0f KB", kb)
      map.putString("sizeLabel", label)
    }
    return map
  }

  @ReactMethod
  fun pickImages(maxCount: Int, promise: Promise) {
    val activity = context.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "Activity unavailable")
      return
    }
    pendingPromise?.resolve(Arguments.createArray())
    val cap = if (maxCount in 1..10) maxCount else 3
    pendingPromise = promise
    pendingKind = "image"
    pendingMax = cap
    try {
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        Intent(MediaStore.ACTION_PICK_IMAGES).apply {
          putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, cap)
          type = "image/*"
        }
      } else {
        Intent(Intent.ACTION_GET_CONTENT).apply {
          type = "image/*"
          putExtra(Intent.EXTRA_ALLOW_MULTIPLE, cap > 1)
          addCategory(Intent.CATEGORY_OPENABLE)
        }
      }
      activity.startActivityForResult(intent, REQ_PICK_IMAGES)
    } catch (err: Exception) {
      pendingPromise = null
      promise.reject("PICK_LAUNCH_ERROR", err.message, err)
    }
  }

  @ReactMethod
  fun captureCameraPhoto(promise: Promise) {
    val activity = context.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "Activity unavailable")
      return
    }
    try {
      val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, "rivo_cam_${System.currentTimeMillis()}.jpg")
        put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Rivo")
        }
      }
      val outUri = context.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
      if (outUri == null) {
        promise.reject("CAMERA_URI_ERROR", "Unable to create camera output URI")
        return
      }
      pendingPromise?.resolve(null)
      pendingPromise = promise
      pendingCameraUri = outUri
      val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
        putExtra(MediaStore.EXTRA_OUTPUT, outUri)
        addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      activity.startActivityForResult(intent, REQ_CAPTURE_CAMERA)
    } catch (err: Exception) {
      pendingPromise = null
      pendingCameraUri = null
      promise.reject("CAMERA_LAUNCH_ERROR", err.message, err)
    }
  }

  @ReactMethod
  fun pickFiles(maxCount: Int, promise: Promise) {
    val activity = context.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "Activity unavailable")
      return
    }
    pendingPromise?.resolve(Arguments.createArray())
    val cap = if (maxCount in 1..10) maxCount else 3
    pendingPromise = promise
    pendingKind = "file"
    pendingMax = cap
    try {
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "*/*"
        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, cap > 1)
        putExtra(
          Intent.EXTRA_MIME_TYPES,
          arrayOf("application/pdf", "text/*", "application/json", "application/xml", "image/*")
        )
      }
      activity.startActivityForResult(intent, REQ_PICK_FILES)
    } catch (err: Exception) {
      pendingPromise = null
      promise.reject("FILE_LAUNCH_ERROR", err.message, err)
    }
  }

  @ReactMethod
  fun copyUriToCache(uriString: String, promise: Promise) {
    try {
      if (uriString.startsWith("file://") || uriString.startsWith("/")) {
        promise.resolve(uriString.removePrefix("file://"))
        return
      }
      val uri = Uri.parse(uriString)
      val resolver = context.contentResolver
      val mime = resolver.getType(uri) ?: "image/jpeg"
      val ext = when {
        mime.contains("png") -> "png"
        mime.contains("webp") -> "webp"
        mime.contains("gif") -> "gif"
        else -> "jpg"
      }
      val outDir = File(context.cacheDir, "vision_inputs").apply { mkdirs() }
      val outFile = File(outDir, "img_${System.currentTimeMillis()}_${uri.hashCode()}.$ext")
      resolver.openInputStream(uri)?.use { input ->
        FileOutputStream(outFile).use { output ->
          input.copyTo(output)
        }
      } ?: run {
        promise.reject("OPEN_FAILED", "Cannot open input stream for $uriString")
        return
      }
      promise.resolve(outFile.absolutePath)
    } catch (err: Exception) {
      promise.reject("COPY_FAILED", err.message, err)
    }
  }

  @ReactMethod
  fun getRecentImages(limit: Int, promise: Promise) {
    try {
      val result = Arguments.createArray()
      val projection = arrayOf(
        MediaStore.Images.Media._ID,
        MediaStore.Images.Media.DISPLAY_NAME,
        MediaStore.Images.Media.MIME_TYPE,
        MediaStore.Images.Media.DATE_ADDED,
        MediaStore.Images.Media.SIZE
      )
      val sortOrder = "${MediaStore.Images.Media.DATE_ADDED} DESC"
      val resolver = context.contentResolver
      val maxItems = if (limit > 0) limit else 40

      resolver.query(
        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
        projection,
        null,
        null,
        sortOrder
      )?.use { cursor ->
        val idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
        val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
        val mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.MIME_TYPE)
        val dateCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
        val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.SIZE)

        var count = 0
        while (cursor.moveToNext() && count < maxItems) {
          val id = cursor.getLong(idCol)
          val uri = ContentUris.withAppendedId(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            id
          )
          val name = cursor.getString(nameCol) ?: "image_$id.jpg"
          val mime = cursor.getString(mimeCol) ?: "image/jpeg"
          val addedSec = cursor.getLong(dateCol)
          val sizeBytes = cursor.getLong(sizeCol)

          val map = Arguments.createMap()
          map.putString("id", "media-$id")
          map.putString("kind", "image")
          map.putString("name", name)
          map.putString("uri", uri.toString())
          map.putString("mimeType", mime)
          map.putDouble("addedAt", (addedSec * 1000L).toDouble())
          if (sizeBytes > 0L) {
            val kb = sizeBytes / 1024.0
            val label = if (kb >= 1024.0) String.format("%.1f MB", kb / 1024.0) else String.format("%.0f KB", kb)
            map.putString("sizeLabel", label)
          }
          result.pushMap(map)
          count += 1
        }
      }
      promise.resolve(result)
    } catch (err: Exception) {
      promise.reject("MEDIA_QUERY_ERROR", err.message, err)
    }
  }

  private fun ensureGalleryUri(uriString: String): Uri? {
    val cleanPath = uriString.removePrefix("file://")
    val sourceFile = File(cleanPath)
    if (!sourceFile.exists()) return null
    val displayName = sourceFile.name.ifBlank { "rivo_${System.currentTimeMillis()}.png" }
    val resolver = context.contentResolver
    var galleryUri: Uri? = null

    val projection = arrayOf(MediaStore.Images.Media._ID)
    val selection = "${MediaStore.Images.Media.DISPLAY_NAME} = ?"
    resolver.query(
      MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
      projection,
      selection,
      arrayOf(displayName),
      null
    )?.use { cursor ->
      if (cursor.moveToFirst()) {
        val id = cursor.getLong(cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID))
        galleryUri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
      }
    }

    if (galleryUri == null) {
      val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, displayName)
        put(MediaStore.Images.Media.MIME_TYPE, "image/png")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/Rivo AI")
          put(MediaStore.Images.Media.IS_PENDING, 1)
        }
      }
      val inserted = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
      if (inserted != null) {
        resolver.openOutputStream(inserted)?.use { out ->
          sourceFile.inputStream().use { input ->
            input.copyTo(out)
          }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          val finishValues = ContentValues().apply {
            put(MediaStore.Images.Media.IS_PENDING, 0)
          }
          resolver.update(inserted, finishValues, null, null)
        }
        galleryUri = inserted
      }
    }
    return galleryUri ?: Uri.fromFile(sourceFile)
  }

  @ReactMethod
  fun saveToGallery(uriString: String, promise: Promise) {
    try {
      val targetUri = ensureGalleryUri(uriString)
      if (targetUri == null) {
        promise.reject("FILE_NOT_FOUND", "Generated image file not found.")
        return
      }
      postSavedNotification(targetUri)
      promise.resolve(targetUri.toString())
    } catch (err: Exception) {
      promise.reject("GALLERY_SAVE_ERROR", err.message, err)
    }
  }

  private fun postSavedNotification(imageUri: Uri) {
    try {
      val channelId = "rivo_saved_images"
      val manager = context.getSystemService(NotificationManager::class.java) ?: return
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(
          channelId,
          "Saved Images",
          NotificationManager.IMPORTANCE_DEFAULT
        )
        manager.createNotificationChannel(channel)
      }
      val viewIntent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(imageUri, "image/png")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      val pendingIntent = PendingIntent.getActivity(
        context,
        imageUri.hashCode(),
        viewIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      val notification = NotificationCompat.Builder(context, channelId)
        .setSmallIcon(android.R.drawable.stat_sys_download_done)
        .setContentTitle("Image saved")
        .setContentText("Saved to Pictures/Rivo AI · Tap to view")
        .setAutoCancel(true)
        .setContentIntent(pendingIntent)
        .build()
      manager.notify((System.currentTimeMillis() and 0x7FFFFFFF).toInt(), notification)
    } catch (_: Exception) {
    }
  }

  @ReactMethod
  fun openInGallery(uriString: String, promise: Promise) {
    try {
      val targetUri = ensureGalleryUri(uriString)
      if (targetUri == null) {
        promise.reject("FILE_NOT_FOUND", "Generated image file not found.")
        return
      }
      val viewIntent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(targetUri, "image/png")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(viewIntent)
      promise.resolve(targetUri.toString())
    } catch (err: Exception) {
      promise.reject("GALLERY_OPEN_ERROR", err.message, err)
    }
  }

  @ReactMethod
  fun shareImage(uriString: String, promise: Promise) {
    try {
      val targetUri = ensureGalleryUri(uriString)
      if (targetUri == null) {
        promise.reject("FILE_NOT_FOUND", "Generated image file not found.")
        return
      }
      val shareIntent = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, targetUri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      val chooser = Intent.createChooser(shareIntent, "Share image").apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      context.startActivity(chooser)
      promise.resolve(targetUri.toString())
    } catch (err: Exception) {
      promise.reject("SHARE_IMAGE_ERROR", err.message, err)
    }
  }

  private fun decodePdfLiteral(raw: String): String {
    val sb = StringBuilder()
    var i = 0
    while (i < raw.length) {
      val c = raw[i]
      if (c == '\\' && i + 1 < raw.length) {
        val next = raw[i + 1]
        when (next) {
          'n' -> { sb.append('\n'); i += 2 }
          'r' -> { sb.append(' '); i += 2 }
          't' -> { sb.append(' '); i += 2 }
          'b', 'f' -> { i += 2 }
          '(', ')', '\\' -> { sb.append(next); i += 2 }
          '\r', '\n' -> { i += 2 }
          in '0'..'7' -> {
            var oct = ""
            var j = i + 1
            while (j < raw.length && j < i + 4 && raw[j] in '0'..'7') {
              oct += raw[j]
              j += 1
            }
            val code = oct.toIntOrNull(8)
            if (code != null && code in 32..126) sb.append(code.toChar())
            i = j
          }
          else -> { sb.append(next); i += 2 }
        }
      } else {
        if (c.code in 32..126 || c.code >= 160 || c == '\n' || c == '\t') sb.append(c)
        i += 1
      }
    }
    return sb.toString()
  }

  private fun decodePdfHex(hexRaw: String): String {
    val clean = hexRaw.replace(Regex("""[^0-9A-Fa-f]"""), "")
    if (clean.length < 2) return ""
    val evenLen = clean.length - (clean.length % 2)
    val bytes = ByteArray(evenLen / 2)
    for (i in 0 until evenLen step 2) {
      bytes[i / 2] = clean.substring(i, i + 2).toInt(16).toByte()
    }
    val sb = StringBuilder()
    val hasBom = bytes.size >= 2 &&
      (bytes[0].toInt() and 0xFF) == 0xFE &&
      (bytes[1].toInt() and 0xFF) == 0xFF
    val looksUtf16 = hasBom || (bytes.size >= 4 && bytes.size % 2 == 0 && bytes[0].toInt() == 0)
    if (looksUtf16) {
      val start = if (hasBom) 2 else 0
      var i = start
      while (i + 1 < bytes.size) {
        val code = ((bytes[i].toInt() and 0xFF) shl 8) or (bytes[i + 1].toInt() and 0xFF)
        if (code in 32..126 || code >= 160 || code == '\n'.code || code == '\t'.code) {
          sb.append(code.toChar())
        }
        i += 2
      }
    } else {
      for (b in bytes) {
        val code = b.toInt() and 0xFF
        if (code in 32..126 || code >= 160 || code == '\n'.code || code == '\t'.code) {
          sb.append(code.toChar())
        }
      }
    }
    return sb.toString()
  }

  private fun extractTextFromPdfStream(streamText: String, out: StringBuilder, maxChars: Int) {
    val tjRegex = Regex("""(?:\(((?:\\.|[^\\()])*)\)|<([0-9A-Fa-f\s]+)>)\s*(?:Tj|'|")""")
    val tjArrayRegex = Regex("""\[(.*?)\]\s*TJ""", RegexOption.DOT_MATCHES_ALL)
    val tjItemRegex = Regex("""\(((?:\\.|[^\\()])*)\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)""")
    val literalRegex = Regex("""\(((?:\\.|[^\\()])*)\)""")
    val btEtRegex = Regex("""BT(.*?)ET""", RegexOption.DOT_MATCHES_ALL)

    val blocks = btEtRegex.findAll(streamText)
    var foundBlock = false
    for (block in blocks) {
      foundBlock = true
      if (out.length >= maxChars) break
      val body = block.groupValues[1]
      var emittedLine = false
      for (m in tjArrayRegex.findAll(body)) {
        val arr = m.groupValues[1]
        var lineHasText = false
        for (im in tjItemRegex.findAll(arr)) {
          val lit = im.groups[1]?.value
          val hex = im.groups[2]?.value
          val numStr = im.groups[3]?.value
          if (lit != null) {
            val piece = decodePdfLiteral(lit)
            if (piece.isNotEmpty()) {
              out.append(piece)
              lineHasText = true
              emittedLine = true
            }
          } else if (hex != null) {
            val piece = decodePdfHex(hex)
            if (piece.isNotEmpty()) {
              out.append(piece)
              lineHasText = true
              emittedLine = true
            }
          } else if (numStr != null && lineHasText) {
            val kern = numStr.toDoubleOrNull() ?: 0.0
            if (kern <= -120.0 && out.isNotEmpty() && !out[out.length - 1].isWhitespace()) {
              out.append(' ')
            }
          }
        }
        if (lineHasText) out.append('\n')
      }
      if (!emittedLine) {
        for (m in tjRegex.findAll(body)) {
          val lit = m.groups[1]?.value
          val hex = m.groups[2]?.value
          val piece = if (lit != null) decodePdfLiteral(lit).trim() else if (hex != null) decodePdfHex(hex).trim() else ""
          if (piece.isNotEmpty()) {
            out.append(piece).append('\n')
            emittedLine = true
          }
        }
      }
    }

    if (!foundBlock) {
      for (m in literalRegex.findAll(streamText)) {
        if (out.length >= maxChars) break
        val piece = decodePdfLiteral(m.groupValues[1]).trim()
        if (piece.length >= 2 && piece.any { it.isLetterOrDigit() }) {
          out.append(piece).append(' ')
        }
      }
    }
  }

  private fun extractPdfText(bytes: ByteArray, maxChars: Int): String {
    val raw = String(bytes, Charsets.ISO_8859_1)
    val out = StringBuilder()
    var searchIdx = 0
    while (searchIdx < raw.length && out.length < maxChars) {
      val sStart = raw.indexOf("stream", searchIdx)
      if (sStart == -1) break
      var dataStart = sStart + 6
      if (dataStart < raw.length && raw[dataStart] == '\r') dataStart += 1
      if (dataStart < raw.length && raw[dataStart] == '\n') dataStart += 1
      val sEnd = raw.indexOf("endstream", dataStart)
      if (sEnd == -1) break
      val headerStart = maxOf(0, sStart - 512)
      val header = raw.substring(headerStart, sStart)
      val isFlate = header.contains("FlateDecode", ignoreCase = true)
      val isImage = header.contains("/Subtype/Image") || header.contains("/Subtype /Image")
      if (!isImage && sEnd > dataStart) {
        val sliceEnd = if (bytes[sEnd - 1] == '\n'.code.toByte()) {
          if (sEnd - 2 >= dataStart && bytes[sEnd - 2] == '\r'.code.toByte()) sEnd - 2 else sEnd - 1
        } else sEnd
        if (sliceEnd > dataStart) {
          val streamBytes = bytes.copyOfRange(dataStart, sliceEnd)
          val decodedText = if (isFlate) {
            try {
              InflaterInputStream(ByteArrayInputStream(streamBytes)).use { inf ->
                val bos = ByteArrayOutputStream()
                val buf = ByteArray(4096)
                var total = 0
                while (total < 512_000) {
                  val n = inf.read(buf)
                  if (n <= 0) break
                  bos.write(buf, 0, n)
                  total += n
                }
                String(bos.toByteArray(), Charsets.ISO_8859_1)
              }
            } catch (_: Exception) {
              ""
            }
          } else {
            String(streamBytes, Charsets.ISO_8859_1)
          }
          if (decodedText.isNotEmpty() && (decodedText.contains("BT") || decodedText.contains("Tj") || decodedText.contains("TJ"))) {
            extractTextFromPdfStream(decodedText, out, maxChars)
          }
        }
      }
      searchIdx = sEnd + 9
    }
    return out.toString()
      .replace(Regex("""[ \t]{2,}"""), " ")
      .replace(Regex("""\n{3,}"""), "\n\n")
      .trim()
      .take(maxChars)
  }

  @ReactMethod
  fun extractTextFromFile(uriString: String, maxChars: Int, promise: Promise) {
    try {
      val limit = maxChars.coerceIn(500, 12000)
      val bytes = if (uriString.startsWith("file://") || uriString.startsWith("/")) {
        val file = File(uriString.removePrefix("file://"))
        if (!file.exists()) {
          promise.resolve("")
          return
        }
        FileInputStream(file).use { input ->
          val bos = ByteArrayOutputStream()
          val buf = ByteArray(8192)
          var total = 0
          while (total < 4_000_000) {
            val n = input.read(buf)
            if (n <= 0) break
            bos.write(buf, 0, n)
            total += n
          }
          bos.toByteArray()
        }
      } else {
        val uri = Uri.parse(uriString)
        context.contentResolver.openInputStream(uri)?.use { input ->
          val bos = ByteArrayOutputStream()
          val buf = ByteArray(8192)
          var total = 0
          while (total < 4_000_000) {
            val n = input.read(buf)
            if (n <= 0) break
            bos.write(buf, 0, n)
            total += n
          }
          bos.toByteArray()
        } ?: run {
          promise.resolve("")
          return
        }
      }

      val isPdf = bytes.size >= 4 &&
        bytes[0] == '%'.code.toByte() &&
        bytes[1] == 'P'.code.toByte() &&
        bytes[2] == 'D'.code.toByte() &&
        bytes[3] == 'F'.code.toByte()

      val extracted = if (isPdf) {
        extractPdfText(bytes, limit)
      } else {
        String(bytes, Charsets.UTF_8)
          .replace('\u0000', ' ')
          .trim()
          .take(limit)
      }
      promise.resolve(extracted)
    } catch (err: Exception) {
      promise.resolve("")
    }
  }

  @ReactMethod
  fun deleteMediaFile(uriString: String, promise: Promise) {
    try {
      val resolver = context.contentResolver
      if (uriString.startsWith("content://")) {
        try {
          resolver.delete(Uri.parse(uriString), null, null)
        } catch (_: Exception) {
        }
        promise.resolve(true)
        return
      }
      val cleanPath = uriString.removePrefix("file://")
      val file = File(cleanPath)
      val displayName = file.name
      val cacheRoot = context.cacheDir.canonicalPath
      val filesRoot = context.filesDir.canonicalPath
      if (file.exists()) {
        val canonical = file.canonicalPath
        if (canonical.startsWith(cacheRoot) || canonical.startsWith(filesRoot)) {
          file.delete()
        }
      }
      if (displayName.isNotBlank()) {
        try {
          val selection = "${MediaStore.Images.Media.DISPLAY_NAME} = ?"
          resolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            arrayOf(MediaStore.Images.Media._ID),
            selection,
            arrayOf(displayName),
            null
          )?.use { cursor ->
            while (cursor.moveToNext()) {
              val id = cursor.getLong(cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID))
              val galleryUri = ContentUris.withAppendedId(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                id
              )
              try {
                resolver.delete(galleryUri, null, null)
              } catch (_: Exception) {
              }
            }
          }
        } catch (_: Exception) {
        }
      }
      promise.resolve(true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  companion object {
    private const val REQ_PICK_IMAGES = 9411
    private const val REQ_PICK_FILES = 9412
    private const val REQ_CAPTURE_CAMERA = 9413
  }
}
