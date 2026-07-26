package com.alertstream.mobile

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

class SosWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
        val launchIntent = Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_MAIN
            addCategory(Intent.CATEGORY_LAUNCHER)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(AlertStreamNativeModule.QUICK_SOS_WIDGET_EXTRA, true)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            112,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        widgetIds.forEach { widgetId ->
            val views = RemoteViews(context.packageName, R.layout.sos_widget)
            views.setOnClickPendingIntent(R.id.sos_widget_button, pendingIntent)
            manager.updateAppWidget(widgetId, views)
        }
    }
}
