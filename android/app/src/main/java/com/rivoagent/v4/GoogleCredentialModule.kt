package com.rivoagent.v4

import android.os.CancellationSignal
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import java.util.concurrent.Executors

class GoogleCredentialModule(
  private val context: ReactApplicationContext
) : ReactContextBaseJavaModule(context) {
  private val executor = Executors.newSingleThreadExecutor()

  override fun getName(): String = "RivoGoogleCredential"

  @ReactMethod
  fun signIn(webClientId: String, filterByAuthorized: Boolean, promise: Promise) {
    val activity = context.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No active Activity available.")
      return
    }

    val googleIdOption = GetGoogleIdOption.Builder()
      .setFilterByAuthorizedAccounts(filterByAuthorized)
      .setServerClientId(webClientId)
      .setAutoSelectEnabled(false)
      .build()

    val request = GetCredentialRequest.Builder()
      .addCredentialOption(googleIdOption)
      .build()

    val credentialManager = CredentialManager.create(activity)
    credentialManager.getCredentialAsync(
      activity,
      request,
      CancellationSignal(),
      executor,
      object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
        override fun onResult(result: GetCredentialResponse) {
          val credential = result.credential
          if (
            credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
          ) {
            try {
              val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
              val map = Arguments.createMap()
              map.putString("idToken", googleCredential.idToken)
              map.putString("email", googleCredential.id)
              map.putString("displayName", googleCredential.displayName)
              promise.resolve(map)
            } catch (e: Exception) {
              promise.reject("TOKEN_PARSE_ERROR", e.message, e)
            }
          } else {
            promise.reject("UNEXPECTED_CREDENTIAL", "Unexpected credential type.")
          }
        }

        override fun onError(e: GetCredentialException) {
          when (e) {
            is GetCredentialCancellationException ->
              promise.reject("SIGN_IN_CANCELLED", "Sign-in cancelled.")
            is NoCredentialException ->
              promise.reject("NO_CREDENTIAL", e.message ?: "No Google accounts available.")
            else ->
              promise.reject("CREDENTIAL_ERROR", e.message ?: "Credential Manager failed.", e)
          }
        }
      }
    )
  }

  @ReactMethod
  fun signOut(promise: Promise) {
    val credentialManager = CredentialManager.create(context)
    credentialManager.clearCredentialStateAsync(
      ClearCredentialStateRequest(),
      CancellationSignal(),
      executor,
      object : CredentialManagerCallback<Void?, ClearCredentialException> {
        override fun onResult(result: Void?) {
          promise.resolve(true)
        }

        override fun onError(e: ClearCredentialException) {
          promise.resolve(false)
        }
      }
    )
  }
}
