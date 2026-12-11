package com.vizney.calendar.data

import com.vizney.calendar.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/** 서버(Apps Script)가 돌려준 오류. message 는 사용자에게 보여 줄 한국어 문장. */
class ApiError(val code: String, val detail: String = "") : Exception(errorText(code))

private val TEXT = mapOf(
    "network" to "인터넷 연결을 확인해 주세요.",
    "not_authenticated" to "로그인이 끝났어요. 다시 로그인해 주세요.",
    "not_member" to "이 캘린더에 들어와 있지 않아요.",
    "login_failed" to "카카오 로그인을 마치지 못했어요. 다시 해 주세요.",
    "login_cancelled" to "카카오 로그인을 취소했어요.",
    "kakao_app" to "카카오톡 로그인이 안 됐어요.",
    "app_login_server" to "서버가 카카오 로그인을 확인하지 못했어요.",
    "couple_full" to "이미 두 사람이 쓰고 있어요.",
    "role_taken" to "그 자리는 이미 있어요.",
    "todo_exists" to "할 일 목록 카테고리는 하나만 둘 수 있어요.",
    "server_not_ready" to "서버 설정이 아직 끝나지 않았어요(Apps Script 스크립트 속성).",
    "too_many_requests" to "잠시 뒤에 다시 해 주세요.",
    "forbidden" to "내가 쓴 것만 지울 수 있어요.",
    "not_found" to "지워졌거나 찾을 수 없어요.",
    "unknown_function" to "서버가 아직 예전 버전이에요. Code.gs 를 새 버전으로 배포해 주세요.",
    "photos_not_ready" to "사진 저장소가 아직 준비되지 않았어요(Apps Script 다시 배포).",
    // AI 도우미 (server/ai.js)
    "ai_not_configured" to "AI 도우미가 아직 준비되지 않았어요(서버에 키를 넣어야 해요).",
    "ai_consent_required" to "AI 도우미를 먼저 켜 주세요.",
    "ai_limit" to "오늘 AI 도우미를 많이 써서 내일 다시 쓸 수 있어요.",
    "ai_busy" to "AI 도우미가 바빠요. 잠시 뒤에 다시 해 주세요.",
    "ai_refused" to "이 내용은 AI 도우미가 읽지 못했어요.",
    "ai_failed" to "AI 도우미가 답을 만들지 못했어요. 다시 해 주세요.",
)

fun errorText(code: String): String = TEXT[code]
    ?: if (code.startsWith("bad_input")) "입력한 값을 확인해 주세요." else "서버에서 문제가 생겼어요. 잠시 뒤에 다시 해 주세요."

val json = Json {
    ignoreUnknownKeys = true
    explicitNulls = true
    encodeDefaults = true
    coerceInputValues = true
}

/** 서버에 한 번 다녀온다: POST {fn, p, token} → {ok, data | error} */
object Api {
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .writeTimeout(90, TimeUnit.SECONDS)
        .followRedirects(true) // Apps Script 는 답을 다른 주소로 넘겨서 준다(POST → GET)
        .build()
    private val TEXT_PLAIN = "text/plain;charset=utf-8".toMediaType()

    suspend fun call(fn: String, p: JsonObject = JsonObject(emptyMap()), token: String? = null): JsonElement =
        withContext(Dispatchers.IO) {
            val body = buildJsonObject {
                put("fn", fn)
                put("p", p)
                if (token != null) put("token", token)
            }.toString()
            val req = Request.Builder().url(BuildConfig.API_URL).post(body.toRequestBody(TEXT_PLAIN)).build()
            val (status, text) = try {
                client.newCall(req).execute().use { it.code to (it.body?.string() ?: "") }
            } catch (e: IOException) {
                throw ApiError("network")
            }
            val obj = runCatching { json.parseToJsonElement(text) as JsonObject }.getOrNull()
            val ok = obj?.get("ok")?.jsonPrimitive?.booleanOrNull
            if (status !in 200..299 || obj == null || ok == null) throw ApiError(if (status == 429) "too_many_requests" else "server_error")
            if (!ok) {
                val err = obj["error"]?.jsonPrimitive?.contentOrNull ?: "server_error"
                val code = err.substringBefore(':')
                throw ApiError(code, err.substringAfter(':', ""))
            }
            obj["data"] ?: JsonNull
        }
}
