package com.rivoagent.v4

import android.app.ActivityManager
import android.app.NotificationManager
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

class SetupPermissionsPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(
      SetupPermissionsModule(context),
      RivoSpeechModule(context),
      ModelDownloaderModule(context),
      RivoImageGenModule(context),
      MediaLibraryModule(context),
      GoogleCredentialModule(context),
      RivoNotificationsModule(context),
      RivoAudioVadModule(context),
      RivoVoiceCallModule(context),
    )

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}

private class SetupPermissionsModule(
  private val context: ReactApplicationContext
) : ReactContextBaseJavaModule(context) {
  override fun getName(): String = "RivoSetupPermissions"

  @ReactMethod
  fun getStatus(promise: Promise) {
    val notifications = context.getSystemService(NotificationManager::class.java)
    val activityManager = context.getSystemService(ActivityManager::class.java)
    val status = Arguments.createMap()
    status.putBoolean("notifications", notifications.areNotificationsEnabled())
    status.putBoolean(
      "backgroundWork",
      Build.VERSION.SDK_INT < Build.VERSION_CODES.P || !activityManager.isBackgroundRestricted
    )
    promise.resolve(status)
  }
}
