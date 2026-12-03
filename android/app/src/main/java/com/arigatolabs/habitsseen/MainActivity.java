package com.arigatolabs.habitsseen;

import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.codetrixstudio.capacitor.GoogleAuth.GoogleAuth;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        DirectOtaPlugin.prepareActiveBundleOnLaunch(this);
        registerPlugin(GoogleAuth.class);
        registerPlugin(DirectOtaPlugin.class);
        super.onCreate(savedInstanceState);
        applyLightSystemBars();
        DirectOtaPlugin.armBootWatchdogIfNeeded(this);
    }

    @Override
    public void onResume() {
        super.onResume();
        applyLightSystemBars();
        DirectOtaPlugin.handleActivityResume(this);
    }

    private void applyLightSystemBars() {
        if (getWindow() == null || getWindow().getDecorView() == null) return;
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(true);
            controller.setAppearanceLightNavigationBars(true);
        }
    }
}
