package com.alertstream.mobile

import android.Manifest
import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.location.Geocoder
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.telephony.SmsManager
import android.telephony.SubscriptionManager
import android.util.Log
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.Locale
import java.util.UUID

class AlertStreamNativeModule(
    private val context: ReactApplicationContext
) : ReactContextBaseJavaModule(context), TextToSpeech.OnInitListener {
    private var textToSpeech: TextToSpeech? = TextToSpeech(context, this)
    private var speechReady = false
    private var volumeSosEnabled = false
    private var volumePressCount = 0
    private var volumeWindowDeadline = 0L

    init {
        activeInstance = this
    }

    companion object {
        const val QUICK_SOS_WIDGET_EXTRA = "alertstream_quick_sos_widget"
        private const val VOLUME_WINDOW_MS = 2000L
        private const val SMS_DEDUPLICATION_WINDOW_MS = 30_000L

        @Volatile
        private var activeInstance: AlertStreamNativeModule? = null

        fun handleVolumeDownPress(): Boolean = activeInstance?.recordVolumeDownPress() ?: false

        fun notifyQuickSosWidgetOpened(): Boolean =
            activeInstance?.emitEvent("quickSosWidgetOpened") ?: false
    }

    override fun getName(): String = "AlertStreamNative"

    override fun onInit(status: Int) {
        speechReady = status == TextToSpeech.SUCCESS
    }

    @ReactMethod
    fun addListener(eventName: String) = Unit

    @ReactMethod
    fun removeListeners(count: Int) = Unit

    @ReactMethod
    fun setVolumeSosEnabled(enabled: Boolean, promise: Promise) {
        volumeSosEnabled = enabled
        resetVolumeShortcut()
        promise.resolve(null)
    }

    @ReactMethod
    fun consumeQuickSosLaunch(promise: Promise) {
        val intent = currentActivity?.intent
        val openedFromWidget = intent?.getBooleanExtra(QUICK_SOS_WIDGET_EXTRA, false) == true
        if (openedFromWidget) intent?.removeExtra(QUICK_SOS_WIDGET_EXTRA)
        promise.resolve(openedFromWidget)
    }

    private fun recordVolumeDownPress(): Boolean {
        if (!volumeSosEnabled || currentActivity == null) return false
        val now = SystemClock.elapsedRealtime()
        if (now > volumeWindowDeadline) volumePressCount = 0
        if (volumePressCount == 0) volumeWindowDeadline = now + VOLUME_WINDOW_MS
        volumePressCount += 1
        if (volumePressCount >= 3) {
            resetVolumeShortcut()
            emitEvent("volumeSosTriggered")
        }
        return true
    }

    private fun resetVolumeShortcut() {
        volumePressCount = 0
        volumeWindowDeadline = 0L
    }

    private fun emitEvent(name: String, payload: Any? = null): Boolean {
        if (!context.hasActiveReactInstance()) return false
        context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(name, payload)
        return true
    }

    private fun smsResult(requestId: String, status: String, errorCode: String?, partsCount: Int) =
        Arguments.createMap().apply {
            putString("requestId", requestId)
            putString("status", status)
            if (errorCode == null) putNull("errorCode") else putString("errorCode", errorCode)
            putInt("partsCount", partsCount)
        }

    private fun smsError(resultCode: Int): Pair<String, String> = when (resultCode) {
        SmsManager.RESULT_ERROR_GENERIC_FAILURE -> "failed" to "carrier_rejected"
        SmsManager.RESULT_ERROR_RADIO_OFF -> "radio_unavailable" to "radio_off"
        SmsManager.RESULT_ERROR_NO_SERVICE -> "radio_unavailable" to "no_service"
        SmsManager.RESULT_ERROR_NULL_PDU -> "failed" to "null_pdu"
        SmsManager.RESULT_ERROR_LIMIT_EXCEEDED -> "failed" to "limit_exceeded"
        SmsManager.RESULT_ERROR_FDN_CHECK_FAILURE -> "failed" to "fdn_restricted"
        SmsManager.RESULT_ERROR_SHORT_CODE_NOT_ALLOWED -> "failed" to "short_code_not_allowed"
        SmsManager.RESULT_ERROR_SHORT_CODE_NEVER_ALLOWED -> "failed" to "short_code_blocked"
        SmsManager.RESULT_RADIO_NOT_AVAILABLE -> "radio_unavailable" to "radio_unavailable"
        SmsManager.RESULT_NETWORK_REJECT -> "radio_unavailable" to "network_rejected"
        SmsManager.RESULT_INVALID_ARGUMENTS -> "failed" to "invalid_arguments"
        SmsManager.RESULT_INVALID_STATE -> "radio_unavailable" to "invalid_state"
        SmsManager.RESULT_NO_MEMORY -> "failed" to "modem_memory_unavailable"
        SmsManager.RESULT_INVALID_SMS_FORMAT -> "failed" to "invalid_sms_format"
        SmsManager.RESULT_SYSTEM_ERROR -> "failed" to "system_error"
        SmsManager.RESULT_MODEM_ERROR -> "radio_unavailable" to "modem_error"
        SmsManager.RESULT_NETWORK_ERROR -> "radio_unavailable" to "network_error"
        SmsManager.RESULT_ENCODING_ERROR -> "failed" to "encoding_error"
        SmsManager.RESULT_INVALID_SMSC_ADDRESS -> "failed" to "invalid_smsc"
        SmsManager.RESULT_OPERATION_NOT_ALLOWED -> "failed" to "operation_not_allowed"
        SmsManager.RESULT_INTERNAL_ERROR -> "failed" to "internal_error"
        SmsManager.RESULT_NO_RESOURCES -> "radio_unavailable" to "no_radio_resources"
        SmsManager.RESULT_CANCELLED -> "failed" to "cancelled"
        SmsManager.RESULT_REQUEST_NOT_SUPPORTED -> "failed" to "request_not_supported"
        else -> "failed" to "carrier_rejected"
    }

    @ReactMethod
    fun reverseGeocode(latitude: Double, longitude: Double, promise: Promise) {
        Thread {
            try {
                val addresses = Geocoder(context).getFromLocation(latitude, longitude, 1)
                val address = addresses?.firstOrNull()
                if (address == null) {
                    promise.resolve(null)
                    return@Thread
                }

                val result = Arguments.createMap().apply {
                    putString("featureName", address.featureName)
                    putString("thoroughfare", address.thoroughfare)
                    putString("subLocality", address.subLocality)
                    putString("locality", address.locality)
                    putString("subAdminArea", address.subAdminArea)
                    putString("adminArea", address.adminArea)
                    putString("postalCode", address.postalCode)
                    putString("countryName", address.countryName)
                }
                promise.resolve(result)
            } catch (error: Exception) {
                promise.reject("REVERSE_GEOCODE_FAILED", "Area lookup failed", error)
            }
        }.start()
    }

    @ReactMethod
    fun speak(text: String, language: String, promise: Promise) {
        val engine = textToSpeech
        if (!speechReady || engine == null) {
            promise.reject("SPEECH_UNAVAILABLE", "Speech is unavailable")
            return
        }

        engine.language = if (language == "ml") Locale("ml", "IN") else Locale.US
        val result = engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "alertstream-status")
        if (result == TextToSpeech.SUCCESS) promise.resolve(null)
        else promise.reject("SPEECH_FAILED", "Speech could not be started")
    }

    @ReactMethod
    fun isSmsSupported(promise: Promise) {
        // Some OEM builds omit FEATURE_TELEPHONY_MESSAGING even when the active SIM
        // and system SmsManager fully support text messaging.
        val packageManager = context.packageManager
        val supported = packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY_MESSAGING) ||
            packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
        promise.resolve(supported)
    }

    @ReactMethod
    fun getAvailableSubscriptions(promise: Promise) {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) {
            promise.reject("PHONE_STATE_PERMISSION_DENIED", "Phone permission is required only to choose a SIM")
            return
        }
        try {
            val manager = context.getSystemService(SubscriptionManager::class.java)
            val defaultId = SubscriptionManager.getDefaultSmsSubscriptionId()
            val subscriptions = Arguments.createArray()
            manager.activeSubscriptionInfoList.orEmpty().forEach { info ->
                subscriptions.pushMap(Arguments.createMap().apply {
                    putInt("subscriptionId", info.subscriptionId)
                    putString("displayName", info.displayName?.toString() ?: "SIM ${info.simSlotIndex + 1}")
                    putString("carrierName", info.carrierName?.toString())
                    putNull("phoneNumberMasked")
                    putBoolean("isDefault", info.subscriptionId == defaultId)
                })
            }
            promise.resolve(subscriptions)
        } catch (error: Exception) {
            promise.reject("SIM_LOOKUP_FAILED", "Available SIM cards could not be read", error)
        }
    }

    @ReactMethod
    fun sendEmergencySms(options: ReadableMap, promise: Promise) {
        val requestId = options.getString("requestId")?.trim().orEmpty()
        val phoneNumber = options.getString("phoneNumber")?.trim().orEmpty()
        val message = options.getString("message")?.trim().orEmpty()
        val requestedSubscriptionId = if (options.hasKey("subscriptionId") && !options.isNull("subscriptionId")) options.getInt("subscriptionId") else null

        if (requestId.isBlank() || message.isBlank()) {
            promise.resolve(smsResult(requestId, "failed", "invalid_request", 0))
            return
        }
        if (!Regex("^\\+[1-9][0-9]{7,14}$").matches(phoneNumber)) {
            promise.resolve(smsResult(requestId, "invalid_number", "invalid_e164_number", 0))
            return
        }
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) {
            promise.resolve(smsResult(requestId, "permission_denied", "send_sms_permission_denied", 0))
            return
        }

        val deliveryStore = context.getSharedPreferences("alertstream_sms_delivery", Context.MODE_PRIVATE)
        val deliveryKey = "request:$requestId:$phoneNumber"
        val updatedAtKey = "$deliveryKey:updatedAt"
        val existing = deliveryStore.all[deliveryKey]
        val existingParts = deliveryStore.getInt("$deliveryKey:parts", 1)
        if (existing == "delivered") {
            promise.resolve(smsResult(requestId, "delivered", null, existingParts))
            return
        }
        if (existing == "delivery_pending" || existing == true || existing == "pending") {
            val updatedAt = deliveryStore.getLong(updatedAtKey, 0L)
            val stillProtected = updatedAt > 0L && System.currentTimeMillis() - updatedAt < SMS_DEDUPLICATION_WINDOW_MS
            if (stillProtected) {
                val status = if (existing == "pending") "unknown" else "delivery_pending"
                val code = if (existing == "pending") "previous_result_uncertain" else "already_dispatched"
                promise.resolve(smsResult(requestId, status, code, existingParts))
                return
            }
            deliveryStore.edit()
                .remove(deliveryKey)
                .remove("$deliveryKey:parts")
                .remove(updatedAtKey)
                .commit()
        }

        try {
            val subscriptionManager = context.getSystemService(SubscriptionManager::class.java)
            val activeIds = try {
                if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED) {
                    subscriptionManager.activeSubscriptionInfoList.orEmpty().map { it.subscriptionId }
                } else null
            } catch (_: Exception) { null }
            val defaultId = SubscriptionManager.getDefaultSmsSubscriptionId()
            val subscriptionId = when {
                requestedSubscriptionId != null && (activeIds == null || activeIds.contains(requestedSubscriptionId)) -> requestedSubscriptionId
                SubscriptionManager.isValidSubscriptionId(defaultId) && (activeIds == null || activeIds.contains(defaultId)) -> defaultId
                activeIds?.size == 1 -> activeIds.first()
                else -> null
            }
            if (subscriptionId == null) {
                val errorCode = if ((activeIds?.size ?: 0) > 1) "sim_selection_required" else "no_active_sim"
                promise.resolve(smsResult(requestId, "no_sim", errorCode, 0))
                return
            }

            val manager = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                context.getSystemService(SmsManager::class.java).createForSubscriptionId(subscriptionId)
            } else {
                @Suppress("DEPRECATION")
                SmsManager.getSmsManagerForSubscriptionId(subscriptionId)
            }
            val parts = manager.divideMessage(message)
            val sendId = UUID.randomUUID().toString()
            val sentAction = "${context.packageName}.SMS_SENT.$sendId"
            val deliveredAction = "${context.packageName}.SMS_DELIVERED.$sendId"
            val sentIntents = ArrayList<PendingIntent>(parts.size)
            val deliveredIntents = ArrayList<PendingIntent>(parts.size)
            val handler = Handler(Looper.getMainLooper())
            var promiseSettled = false
            var receiverRegistered = false
            var sentCount = 0
            var deliveredCount = 0
            val sentParts = BooleanArray(parts.size)
            val deliveredParts = BooleanArray(parts.size)

            lateinit var receiver: BroadcastReceiver
            fun unregister() {
                if (!receiverRegistered) return
                receiverRegistered = false
                try { context.unregisterReceiver(receiver) } catch (_: Exception) { Unit }
            }
            fun resolveOnce(status: String, errorCode: String?) {
                if (promiseSettled) return
                promiseSettled = true
                promise.resolve(smsResult(requestId, status, errorCode, parts.size))
            }
            lateinit var timeout: Runnable
            timeout = Runnable {
                synchronized(deliveryKey) {
                    if (!promiseSettled) {
                        deliveryStore.edit()
                            .putString(deliveryKey, "delivery_pending")
                            .putLong(updatedAtKey, System.currentTimeMillis())
                            .apply()
                        resolveOnce("delivery_pending", "sent_callback_timeout")
                        emitEvent("smsDeliveryStatus", smsResult(requestId, "delivery_pending", "sent_callback_timeout", parts.size))
                        handler.postDelayed(timeout, 60_000L)
                        return@synchronized
                    }
                    unregister()
                }
            }

            receiver = object : BroadcastReceiver() {
                override fun onReceive(receiverContext: Context?, intent: Intent?) {
                    synchronized(deliveryKey) {
                        val partIndex = intent?.getIntExtra("partIndex", -1) ?: -1
                        if (intent?.action == sentAction) {
                            if (resultCode != Activity.RESULT_OK) {
                                val (status, code) = smsError(resultCode)
                                val modemError = intent.getIntExtra("errorCode", -1)
                                val detailedCode = if (code == "carrier_rejected" && modemError >= 0) "carrier_rejected_$modemError" else code
                                Log.w("AlertStreamSms", "request=${requestId.take(8)} sent_failed result=$resultCode modem=$modemError code=$detailedCode")
                                deliveryStore.edit().remove(deliveryKey).remove("$deliveryKey:parts").remove(updatedAtKey).apply()
                                handler.removeCallbacks(timeout)
                                resolveOnce(status, detailedCode)
                                emitEvent("smsDeliveryStatus", smsResult(requestId, status, detailedCode, parts.size))
                                unregister()
                                return
                            }
                            if (partIndex in sentParts.indices && !sentParts[partIndex]) {
                                sentParts[partIndex] = true
                                sentCount += 1
                            }
                            if (sentCount == parts.size) {
                                deliveryStore.edit()
                                    .putString(deliveryKey, "delivery_pending")
                                    .putLong(updatedAtKey, System.currentTimeMillis())
                                    .apply()
                                resolveOnce("delivery_pending", null)
                                emitEvent("smsDeliveryStatus", smsResult(requestId, "delivery_pending", null, parts.size))
                                handler.removeCallbacks(timeout)
                                handler.postDelayed(timeout, 60_000L)
                            }
                            return
                        }

                        if (intent?.action == deliveredAction) {
                            if (resultCode == Activity.RESULT_OK && partIndex in deliveredParts.indices && !deliveredParts[partIndex]) {
                                deliveredParts[partIndex] = true
                                deliveredCount += 1
                            }
                            if (deliveredCount == parts.size) {
                                deliveryStore.edit().putString(deliveryKey, "delivered").remove(updatedAtKey).apply()
                                emitEvent("smsDeliveryStatus", smsResult(requestId, "delivered", null, parts.size))
                                handler.removeCallbacks(timeout)
                                unregister()
                            }
                        }
                    }
                }
            }

            val filter = IntentFilter(sentAction).apply { addAction(deliveredAction) }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                // SmsManager dispatches these PendingIntents from the telephony process.
                // The randomized action and package-scoped intent keep the receiver narrow.
                context.registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED)
            } else {
                @Suppress("DEPRECATION")
                context.registerReceiver(receiver, filter)
            }
            receiverRegistered = true

            parts.indices.forEach { index ->
                val sentIntent = Intent(sentAction).setPackage(context.packageName)
                    .setData(Uri.parse("alertstream://sms/sent/$sendId/$index"))
                    .putExtra("partIndex", index)
                val deliveredIntent = Intent(deliveredAction).setPackage(context.packageName)
                    .setData(Uri.parse("alertstream://sms/delivered/$sendId/$index"))
                    .putExtra("partIndex", index)
                val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                sentIntents.add(PendingIntent.getBroadcast(context, index, sentIntent, flags))
                deliveredIntents.add(PendingIntent.getBroadcast(context, parts.size + index, deliveredIntent, flags))
            }

            deliveryStore.edit()
                .putString(deliveryKey, "pending")
                .putInt("$deliveryKey:parts", parts.size)
                .putLong(updatedAtKey, System.currentTimeMillis())
                .commit()
            if (parts.size == 1) manager.sendTextMessage(phoneNumber, null, message, sentIntents[0], deliveredIntents[0])
            else manager.sendMultipartTextMessage(phoneNumber, null, parts, sentIntents, deliveredIntents)
            Log.i("AlertStreamSms", "request=${requestId.take(8)} parts=${parts.size} subscription=$subscriptionId")
            handler.postDelayed(timeout, 5_000L)
        } catch (error: Exception) {
            Log.e(
                "AlertStreamSms",
                "request=${requestId.take(8)} send_exception type=${error.javaClass.simpleName} message=${error.message}",
                error
            )
            deliveryStore.edit().remove(deliveryKey).remove("$deliveryKey:parts").remove(updatedAtKey).apply()
            promise.resolve(smsResult(requestId, "failed", "android_send_exception", 0))
        }
    }

    override fun invalidate() {
        if (activeInstance === this) activeInstance = null
        resetVolumeShortcut()
        textToSpeech?.stop()
        textToSpeech?.shutdown()
        textToSpeech = null
        super.invalidate()
    }
}
