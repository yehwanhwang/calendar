package com.vizney.calendar.data

import com.vizney.calendar.BuildConfig
import com.vizney.calendar.domain.Ticket
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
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
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okio.BufferedSink
import java.io.File
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** 서버가 돌려준 오류. message 는 사용자에게 보여 줄 한국어 문장. */
class ApiError(val code: String, val detail: String = "") : Exception(errorText(code))

private val TEXT = mapOf(
    "network" to "인터넷에 연결되지 않았어요. 연결을 확인하고 다시 해 주세요.",
    "event_gone" to "고치는 사이 상대방이 지운 일정이에요.",
    "solo_exists" to "이미 쓰던 캘린더가 있어요. 가져갈지 골라 주세요.",
    "invite_own" to "내 캘린더의 초대 코드예요. 함께 쓸 사람에게 보내 주세요.",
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
    "todo_exists" to "할 일 목록 카테고리는 하나만 둘 수 있어요.",
    "server_not_ready" to "서비스를 준비하고 있어요. 잠시 뒤에 다시 해 주세요.",
    "too_many_requests" to "요청이 많아 잠시 쉬고 있어요. 조금 뒤에 다시 해 주세요.",
    "forbidden" to "쓴 사람만 고치거나 지울 수 있어요.",
    "not_found" to "지워졌거나 찾을 수 없어요.",
    "unknown_function" to "아직 쓸 수 없는 기능이에요. 앱과 서비스가 업데이트되면 쓸 수 있어요.",
    "photos_not_ready" to "사진을 올릴 준비가 아직 안 됐어요. 잠시 뒤에 다시 해 주세요.",
    "video_full" to "저장 공간이 거의 찼어요. 예전 동영상을 지우고 다시 올려 주세요.",
    // AI (server/ai.js)
    "ai_not_configured" to "설정 → 내 AI 키에 Claude나 ChatGPT 키를 넣어 주세요.",
    "ai_key_invalid" to "이 키로는 AI를 부를 수 없어요. 키를 다시 복사해 넣어 주세요.",
    "bad_input:key" to "Claude 키(sk-ant-…)나 ChatGPT 키(sk-…)를 그대로 붙여 넣어 주세요.",
    "ai_consent_required" to "AI를 먼저 켜 주세요.",
    "ai_limit" to "오늘 AI를 많이 써서 내일 다시 쓸 수 있어요.",
    "ai_busy" to "AI가 바빠요. 잠시 뒤에 다시 해 주세요.",
    "ai_refused" to "이 내용은 AI가 읽지 못했어요.",
    "ai_bad_file" to "보낸 파일을 읽지 못했어요. 암호가 걸렸거나 너무 긴 파일일 수 있어요.",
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
        .build()
    /** AI 가 사진·PDF 를 읽고 답하는 데는 오래 걸린다(서버 server/ai.js 의 MEDIA_TIMEOUT 에 웹 검색까지) */
    private val patient by lazy { client.newBuilder().readTimeout(240, TimeUnit.SECONDS).build() }
    private val SLOW = setOf("askAi")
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
                (if (fn in SLOW) patient else client).newCall(req).execute().use { it.code to (it.body?.string() ?: "") }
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
    private val VIDEO_URL = BuildConfig.API_URL.trimEnd('/') + "/video"
    private val BYTES = "application/octet-stream".toMediaType()

    /** 사진 한 벌을 원본 그대로 보내고 파일 id 를 받는다(서버 photo-upload.js). 예전 서버면 ApiError("bad_request"). */
    suspend fun photo(jpeg: ByteArray, token: String): String = upload(jpeg, JPEG, token)

    // ---- 사진을 서울에서 받기(서버 seoul.js) ----

    /** 서울 올리기 주소 n 개. 서울을 쓸 수 없으면 빈 목록 */
    suspend fun seoulTickets(n: Int, token: String): List<Ticket> =
        post("$PHOTO_URL/seoul?n=$n", ByteArray(0).toRequestBody(BYTES), token)["tickets"]!!.jsonArray.map { it.jsonObject.let { t -> Ticket(t.text("id"), t.text("url")) } }

    /** 받은 주소로 사진 한 벌을 보낸다 */
    suspend fun seoulPut(url: String, jpeg: ByteArray) {
        val (status, _) = send(Request.Builder().url(url).put(jpeg.toRequestBody(JPEG)).build())
        if (status !in 200..299) throw ApiError("server_error")
    }

    /** 다 올렸으니 저장소로 옮겨 달라고 알린다 */
    suspend fun seoulDone(ids: List<String>, token: String) {
        val body = buildJsonObject { put("ids", JsonArray(ids.map { JsonPrimitive(it) })) }.toString()
        post("$PHOTO_URL/seoul/done", body.toRequestBody(BYTES), token)
    }

    /** 일정 대화의 PDF 하나. 사진과 같은 길로 보낸다 */
    suspend fun pdf(bytes: ByteArray, token: String): String = upload(bytes, PDF, token)

    /** 대화에 붙은 PDF 를 파일로 받는다(서버 photo-upload.js 의 sendFile) */
    suspend fun fetchPdf(id: String, token: String, into: File) = fetch(FILE_URL + id, "application/pdf", token, into)

    /** 대화에 붙은 동영상을 통째로 받는다(갤러리에 저장할 때). 재생은 ui/VideoViewer.kt 가 이어 받으며 한다 */
    suspend fun fetchVideo(id: String, token: String, into: File) = fetch(videoUrl(id), "video/", token, into)

    /** 사진 하나를 원본 그대로 받는다(서버 photo-upload.js) */
    suspend fun fetchPhoto(id: String, token: String, into: File) = fetch("$PHOTO_URL/$id", "image/", token, into)

    fun videoUrl(id: String): String = "$VIDEO_URL/$id"

    private suspend fun fetch(url: String, type: String, token: String, into: File) = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(url).header("Authorization", "Bearer $token").build()
        val refused = try {
            photoClient.newCall(req).execute().use { r ->
                if (r.isSuccessful && r.header("Content-Type").orEmpty().startsWith(type)) {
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

    private suspend fun upload(bytes: ByteArray, type: MediaType, token: String): String =
        post(PHOTO_URL, bytes.toRequestBody(type), token).text("id")

    // ---- 동영상 나눠 올리기(서버 video-upload.js) ----

    /** 자리를 잡는다 → (파일 id, 올리기 표) */
    suspend fun videoOpen(size: Long, token: String): Pair<String, String> =
        post("$VIDEO_URL?size=$size", ByteArray(0).toRequestBody(BYTES), token).let { it.text("id") to it.text("upload") }

    /** n 번째(1부터) 조각 → etag. onSent = 이번에 보낸 바이트(다시 보내면 0부터) */
    suspend fun videoPart(id: String, upload: String, n: Int, bytes: ByteArray, token: String, onSent: (Long) -> Unit): String =
        post("${step(id, "part", upload)}&n=$n", CountingBody(bytes, onSent), token).text("etag")

    /** 조각을 합친다 → 종류 */
    suspend fun videoDone(id: String, upload: String, etags: List<String>, token: String): String {
        val body = buildJsonObject { put("etags", JsonArray(etags.map { JsonPrimitive(it) })) }.toString()
        return post(step(id, "done", upload), body.toRequestBody(BYTES), token).text("type")
    }

    suspend fun videoDrop(id: String, upload: String, token: String) {
        post(step(id, "drop", upload), ByteArray(0).toRequestBody(BYTES), token)
    }

    private fun step(id: String, name: String, upload: String) = "${videoUrl(id)}/$name?upload=${URLEncoder.encode(upload, "UTF-8")}"

    /** 얼마나 보냈는지 알려 주는 본문 */
    private class CountingBody(private val bytes: ByteArray, private val onSent: (Long) -> Unit) : RequestBody() {
        override fun contentType() = BYTES
        override fun contentLength() = bytes.size.toLong()
        override fun writeTo(sink: BufferedSink) {
            var at = 0
            onSent(0)
            while (at < bytes.size) {
                val n = minOf(64 * 1024, bytes.size - at)
                sink.write(bytes, at, n)
                sink.flush()
                at += n
                onSent(at.toLong())
            }
        }
    }

    private fun JsonObject.text(key: String): String = get(key)?.jsonPrimitive?.contentOrNull ?: throw ApiError("server_error")

    /** 바이트를 보내고 답의 data 를 받는다 */
    private suspend fun post(url: String, body: RequestBody, token: String): JsonObject {
        val (status, text) = send(Request.Builder().url(url).header("Authorization", "Bearer $token").post(body).build())
        val obj = runCatching { json.parseToJsonElement(text) as JsonObject }.getOrNull()
        val data = obj?.get("data") as? JsonObject
        if (data != null) return data
        val err = obj?.get("error")?.jsonPrimitive?.contentOrNull ?: if (status == 429) "too_many_requests" else "server_error"
        throw ApiError(err.substringBefore(':'), err.substringAfter(':', ""))
    }

    /** 보내고 (상태, 본문)을 받는다. 그만두면(취소) 보내던 것도 끊는다 */
    private suspend fun send(req: Request): Pair<Int, String> = suspendCancellableCoroutine { cont ->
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
}
