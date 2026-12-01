package com.arigatolabs.habitsseen;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.codetrixstudio.capacitor.GoogleAuth.GoogleAuth;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        DirectOtaPlugin.prepareActiveBundleOnLaunch(this);
        registerPlugin(GoogleAuth.class);
        registerPlugin(DirectOtaPlugin.class);
        super.onCreate(savedInstanceState);
        DirectOtaPlugin.armBootWatchdogIfNeeded(this);
    }

    @Override
    public void onResume() {
        super.onResume();
        DirectOtaPlugin.handleActivityResume(this);
    }
}
