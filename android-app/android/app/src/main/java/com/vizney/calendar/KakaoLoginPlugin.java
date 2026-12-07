package com.vizney.calendar;

import android.app.Activity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.kakao.sdk.auth.model.OAuthToken;
import com.kakao.sdk.common.model.ClientError;
import com.kakao.sdk.common.model.ClientErrorCause;
import com.kakao.sdk.user.UserApiClient;
import kotlin.Unit;
import kotlin.jvm.functions.Function2;

/**
 * 카카오 로그인 (네이티브).
 * 카카오톡이 있으면 카카오톡으로, 없거나 카카오톡 로그인이 안 되면 카카오계정 화면으로 로그인한다.
 * 받은 액세스 토큰은 화면(웹)이 서버(Apps Script)로 보내 우리 앱 토큰인지 확인받는다.
 */
@CapacitorPlugin(name = "KakaoLogin")
public class KakaoLoginPlugin extends Plugin {

    private static boolean isCancelled(Throwable error) {
        return error instanceof ClientError && ((ClientError) error).getReason() == ClientErrorCause.Cancelled;
    }

    @PluginMethod
    public void login(PluginCall call) {
        Activity activity = getActivity();
        Function2<OAuthToken, Throwable, Unit> done = (token, error) -> {
            if (error != null) {
                if (isCancelled(error)) call.reject("로그인을 취소했어요.", "cancelled");
                else call.reject(error.getMessage() == null ? "login_failed" : error.getMessage(), "login_failed");
            } else if (token != null) {
                JSObject out = new JSObject();
                out.put("accessToken", token.getAccessToken());
                call.resolve(out);
            } else {
                call.reject("login_failed", "login_failed");
            }
            return Unit.INSTANCE;
        };

        UserApiClient client = UserApiClient.getInstance();
        if (client.isKakaoTalkLoginAvailable(activity)) {
            client.loginWithKakaoTalk(activity, (token, error) -> {
                if (error != null && !isCancelled(error)) {
                    // 카카오톡에 로그인돼 있지 않은 경우 등: 카카오계정으로 다시 시도
                    client.loginWithKakaoAccount(activity, done);
                    return Unit.INSTANCE;
                }
                return done.invoke(token, error);
            });
        } else {
            client.loginWithKakaoAccount(activity, done);
        }
    }

    @PluginMethod
    public void logout(PluginCall call) {
        UserApiClient.getInstance().logout((error) -> {
            call.resolve();
            return Unit.INSTANCE;
        });
    }
}
