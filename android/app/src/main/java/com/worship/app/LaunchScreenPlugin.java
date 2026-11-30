package com.worship.app;

import android.util.Log;
import android.webkit.WebView;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WaslaLaunch")
public class LaunchScreenPlugin extends Plugin {
    @PluginMethod
    public void setScrollIndicator(PluginCall call) {
        boolean visible = Boolean.TRUE.equals(call.getBoolean("visible"));
        getActivity().runOnUiThread(() -> {
            getBridge().getWebView().setVerticalScrollBarEnabled(visible);
            call.resolve();
        });
    }

    @PluginMethod
    public void ready(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        boolean measure = activity.getIntent().getBooleanExtra("waslaMeasureLaunch", false);
        long receivedAt = measure ? System.currentTimeMillis() : 0;
        activity.runOnUiThread(() -> {
            long postedAt = measure ? System.currentTimeMillis() : 0;
            getBridge().getWebView().postVisualStateCallback(0, new WebView.VisualStateCallback() {
                @Override public void onComplete(long id) {
                    long drawableAt = measure ? System.currentTimeMillis() : 0;
                    activity.dismissLaunchCover();
                    long removedAt = measure ? System.currentTimeMillis() : 0;
                    activity.reportFullyDrawn();
                    call.resolve();
                    if (measure) {
                        String screen = call.getString("screen");
                        if (!"pray-preview".equals(screen) && !"pray-live".equals(screen) && !"auth".equals(screen)) {
                            screen = "unmarked";
                        }
                        Log.i("WaslaLaunchTiming", "screen=" + screen
                            + " ready=" + call.getLong("readyAt", 0L)
                            + " requested=" + call.getLong("requestedAt", 0L)
                            + " received=" + receivedAt + " posted=" + postedAt
                            + " drawable=" + drawableAt + " removed=" + removedAt);
                    }
                }
            });
        });
    }
}
