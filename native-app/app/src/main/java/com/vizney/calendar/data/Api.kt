package com.vizney.calendar.data

import com.vizney.calendar.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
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
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Dispatcher
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** 서버(Apps Script)가 돌려준 오류. message 는 사용자에게 보여 줄 한국어 문장. */
class ApiError(val code: String, val detail: String = "") : Exception(errorText(code))

private val TEXT = mapOf(
    "network" to "인터넷에 연결되지 않았어요. 연결을 확인하고 다시 해 주세요.",
    "not_authenticated" to "로그인이 풀렸어요. 다시 로그인해 주세요.",
    "not_member" to "아직 연결된 캘린더가 없어요. 새로 만들거나 초대 코드로 들어와 주세요.",
    "login_failed" to "카카오 로그인을 마치지 못했어요. 다시 해 주세요.",
    "login_cancelled" to "카카오 로그인을 취소했어요.",
    "kakao_app" to "카카오톡으로 로그인하지 못했어요. 다시 해 주세요.",
    "app_login_server" to "카카오 로그인을 확인하지 못했어요. 잠시 뒤에 다시 해 주세요.",
    // 커플 만들기·초대
    "couple_full" to "이 캘린더에는 이미 두 사람이 있어요.",
    "role_taken" to "이 캘린더에는 이미 두 사람이 있어요.",
    "invite_invalid" to "초대 코드를 찾지 못했어요. 초대한 사람에게 받은 코드를 다시 확인해 주세요.",
    "invite_expired" to "기한이 지난 초대 코드예요. 초대한 사람에게 새 코드를 받아 주세요.",
    "already_in_couple" to "이미 다른 캘린더에 들어가 있어요.",
    "too_many_attempts" to "코드를 여러 번 틀렸어요. 한 시간 뒤에 다시 해 주세요.",
    "not_restorable" to "이제는 되돌릴 수 없어요. 보관 기간이 지났거나 상대방이 다른 캘린더로 옮겼어요.",
    "server_moved" to "서버를 옮기는 중이에요. 앱을 닫았다가 다시 열어 주세요.",
    "own_invite" to "내가 만든 초대 코드예요. 이 코드는 함께 쓸 사람에게 보내 주세요.",
    "todo_exists" to "할 일 목록 카테고리는 하나만 둘 수 있어요.",
    "server_not_ready" to "서비스를 준비하고 있어요. 잠시 뒤에 다시 해 주세요.",
    "too_many_requests" to "요청이 많아 잠시 쉬고 있어요. 조금 뒤에 다시 해 주세요.",
    "forbidden" to "쓴 사람만 고치거나 지울 수 있어요.",
    "not_found" to "지워졌거나 찾을 수 없어요.",
    "unknown_function" to "아직 쓸 수 없는 기능이에요. 앱과 서비스가 업데이트되면 쓸 수 있어요.",
    "photos_not_ready" to "사진을 올릴 준비가 아직 안 됐어요. 잠시 뒤에 다시 해 주세요.",
    // AI (server/ai.js)
    "ai_not_configured" to "설정 → 내 AI 키에 Claude나 ChatGPT 키를 넣어 주세요.",
    "ai_key_invalid" to "이 키로는 AI를 부를 수 없어요. 키를 다시 복사해 넣어 주세요.",
    "bad_input:key" to "Claude 키(sk-ant-…)나 ChatGPT 키(sk-…)를 그대로 붙여 넣어 주세요.",
    "ai_consent_required" to "AI를 먼저 켜 주세요.",
    "ai_limit" to "오늘 AI를 많이 써서 내일 다시 쓸 수 있어요.",
    "ai_busy" to "AI가 바빠요. 잠시 뒤에 다시 해 주세요.",
    "ai_refused" to "이 내용은 AI가 읽지 못했어요.",
    "ai_failed" to "AI가 답을 만들지 못했어요. 다시 해 주세요.",
    "guide_changed" to "그 뒤로 지침이 바뀌어 되돌리지 못했어요. 설정 → 대화 속 AI 에서 고쳐 주세요.",
)

fun errorText(code: String): String = TEXT[code]
    ?: if (code.startsWith("bad_input")) "입력한 내용을 다시 확인해 주세요." else "잠깐 문제가 생겼어요. 잠시 뒤에 다시 해 주세요."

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

    /**
     * 사진 올리기 전용. 서버까지 멀어(왕복 150ms 넘게) 한 연결에 몰아 보내면 느리니,
     * HTTP/1.1 로 사진마다 연결을 따로 써서 나란히 보낸다.
     */
    private val photoClient by lazy {
        client.newBuilder()
            .protocols(listOf(Protocol.HTTP_1_1))
            .dispatcher(Dispatcher().apply { maxRequestsPerHost = 8 })
            .writeTimeout(30, TimeUnit.SECONDS) // 이만큼 한 조각도 못 보내면 끊긴 것으로 보고 다시 한다
            .build()
    }
    private val JPEG = "image/jpeg".toMediaType()
    private val PDF = "application/pdf".toMediaType()
    private val PHOTO_URL = BuildConfig.API_URL.trimEnd('/') + "/photo"
    private val FILE_URL = BuildConfig.API_URL.trimEnd('/') + "/file/"

    /** 사진 한 벌을 원본 그대로 보내고 파일 id 를 받는다(서버 photo-upload.js). 예전 서버면 ApiError("bad_request"). */
    suspend fun photo(jpeg: ByteArray, token: String): String = upload(jpeg, JPEG, token)

    /** 일정 대화의 PDF 하나. 사진과 같은 길로 보낸다 */
    suspend fun pdf(bytes: ByteArray, token: String): String = upload(bytes, PDF, token)

    /** 대화에 붙은 PDF 를 파일로 받는다(서버 photo-upload.js 의 sendFile) */
    suspend fun fetchPdf(id: String, token: String, into: File) = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(FILE_URL + id).header("Authorization", "Bearer $token").build()
        val refused = try {
            photoClient.newCall(req).execute().use { r ->
                if (r.isSuccessful && r.header("Content-Type").orEmpty().startsWith("application/pdf")) {
                    into.outputStream().use { out -> r.body!!.byteStream().copyTo(out) }
                    null
                } else r.body?.string().orEmpty()
            }
        } catch (e: IOException) {
            throw ApiError("network")
        }
        if (refused != null) {
            val err = runCatching { (json.parseToJsonElement(refused) as JsonObject)["error"]?.jsonPrimitive?.contentOrNull }.getOrNull() ?: "server_error"
            throw ApiError(err.substringBefore(':'), err.substringAfter(':', ""))
        }
    }

    private suspend fun upload(bytes: ByteArray, type: MediaType, token: String): String {
        val req = Request.Builder().url(PHOTO_URL).header("Authorization", "Bearer $token").post(bytes.toRequestBody(type)).build()
        val (status, text) = suspendCancellableCoroutine<Pair<Int, String>> { cont ->
            val call = photoClient.newCall(req)
            cont.invokeOnCancellation { call.cancel() }
            call.enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) {
                    if (cont.isActive) cont.resumeWithException(ApiError("network"))
                }

                override fun onResponse(call: Call, response: Response) {
                    val got = try {
                        response.use { it.code to (it.body?.string() ?: "") }
                    } catch (e: IOException) {
                        if (cont.isActive) cont.resumeWithException(ApiError("network"))
                        return
                    }
                    if (cont.isActive) cont.resume(got)
                }
            })
        }
        val obj = runCatching { json.parseToJsonElement(text) as JsonObject }.getOrNull()
        val id = ((obj?.get("data") as? JsonObject)?.get("id"))?.jsonPrimitive?.contentOrNull
        if (id != null) return id
        val err = obj?.get("error")?.jsonPrimitive?.contentOrNull ?: if (status == 429) "too_many_requests" else "server_error"
        throw ApiError(err.substringBefore(':'), err.substringAfter(':', ""))
    }
}
