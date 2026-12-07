package com.vizney.calendar;

import android.content.pm.PackageInfo;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** 화면(웹)이 앱 상태를 묻는 곳: 앱 알림(파이어베이스)이 준비됐는지, 앱 버전. */
@CapacitorPlugin(name = "AppInfo")
public class AppInfoPlugin extends Plugin {

    @PluginMethod
    public void get(PluginCall call) {
        JSObject out = new JSObject();
        // google-services.json 이 들어간 빌드에만 google_app_id 가 생긴다. 없으면 알림 등록을 하지 않는다(하면 앱이 멈춘다).
        int id = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        out.put("pushReady", id != 0);
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            out.put("version", info.versionName);
        } catch (Exception e) {
            out.put("version", "");
        }
        call.resolve(out);
    }
}
