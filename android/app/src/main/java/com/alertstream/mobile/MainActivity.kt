package com.alertstream.mobile

import android.content.Intent
import android.view.KeyEvent
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {
    override fun getMainComponentName(): String = "AlertStream"

    override fun createReactActivityDelegate(): ReactActivityDelegate =
        DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (
            event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN &&
            event.action == KeyEvent.ACTION_DOWN &&
            event.repeatCount == 0 &&
            AlertStreamNativeModule.handleVolumeDownPress()
        ) return true
        return super.dispatchKeyEvent(event)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (
            intent.getBooleanExtra(AlertStreamNativeModule.QUICK_SOS_WIDGET_EXTRA, false) &&
            AlertStreamNativeModule.notifyQuickSosWidgetOpened()
        ) intent.removeExtra(AlertStreamNativeModule.QUICK_SOS_WIDGET_EXTRA)
    }
}
