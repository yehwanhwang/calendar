package com.vizney.calendar.data

import android.content.Context
import android.content.SharedPreferences
import com.vizney.calendar.domain.Activity
import com.vizney.calendar.domain.CalEvent
import com.vizney.calendar.domain.Category
import com.vizney.calendar.domain.ChecklistItem
import com.vizney.calendar.domain.Comment
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.domain.DiaryComment
import com.vizney.calendar.domain.ChatFile
import com.vizney.calendar.domain.ChatVideo
import com.vizney.calendar.domain.DiaryPhoto
import com.vizney.calendar.domain.DiaryPost
import com.vizney.calendar.domain.Lunar
import com.vizney.calendar.domain.CalTab
import com.vizney.calendar.domain.CalTabs
import com.vizney.calendar.domain.Notify
import com.vizney.calendar.domain.JobStore
import com.vizney.calendar.domain.OutJob
import com.vizney.calendar.domain.Outbox
import com.vizney.calendar.domain.RepeatEdit
import com.vizney.calendar.domain.Member
import com.vizney.calendar.domain.MemberPrefs
import com.vizney.calendar.domain.Memo
import com.vizney.calendar.domain.Reaction
import com.vizney.calendar.domain.TodoMove
import com.vizney.calendar.domain.TodoMoved
import com.vizney.calendar.domain.Tickets
import com.vizney.calendar.domain.Uploads
import com.vizney.calendar.domain.VideoFile
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import java.io.File
import java.io.RandomAccessFile
import java.util.concurrent.atomic.AtomicLongArray

@Serializable
data class Session(val token: String, val userId: String, val name: String = "")

/** 폰에 두는 사본. 서버와 같은 표 7개. */
/** prefs.hidden 에 이 문자열이 있으면 상대 할 일도 보인다 */
const val PARTNER_TODOS = "~partner-todos"

/** 서버의 두 자리 값 짝(예전 서버는 husband/wife, 새 서버는 a/b). 화면에는 쓰지 않는다. */
val ROLE_PAIR = mapOf("husband" to "wife", "wife" to "husband", "a" to "b", "b" to "a")

@Serializable
data class Snapshot(
    val userId: String,
    val rev: Long = 0,
    val members: Map<String, Member> = emptyMap(),
    val categories: Map<String, Category> = emptyMap(),
    val events: Map<String, CalEvent> = emptyMap(),
    val comments: Map<String, Comment> = emptyMap(),
    val memos: Map<String, Memo> = emptyMap(),
    val activity: Map<String, Activity> = emptyMap(),
    val diary: Map<String, DiaryPost> = emptyMap(),
) {
    val me: Member? get() = members[userId]
    val partner: Member? get() = members.values.firstOrNull { it.userId != userId }
    /** 화면에 보일 이름. 역할(서버 안의 자리 값)은 화면에 쓰지 않는다. */
    fun nameOf(id: String?): String = members[id]?.name?.ifBlank { null } ?: if (id != null && id == userId) "나" else "상대"
    /** 상대 이름(아직 안 들어왔으면 '짝') */
    val partnerName: String get() = partner?.name?.ifBlank { null } ?: "상대방"
    /** 문장 안에서 부를 때: '하늘님', 아직 없으면 '짝' */
    val partnerCall: String get() = com.vizney.calendar.Brand.partnerCall(partner?.name)
    /** 내 자리와 상대 자리(서버의 role 값). 상대가 아직 없으면 남은 자리. */
    val myRole: String? get() = me?.role
    val partnerRole: String? get() = partner?.role ?: myRole?.let { ROLE_PAIR[it] }
    /** 내 이름(아직 없으면 '나') */
    val myName: String get() = me?.name?.ifBlank { null }?.trim() ?: "나"
    /** 카테고리 '누구 일정' 표시: 함께 / 내 이름 / 상대 이름 (나·짝은 이름이 없을 때만) */
    fun ownerLabel(owner: String?): String? = when (owner) {
        null -> null
        "both" -> "함께"
        myRole -> myName
        else -> partnerName
    }
    fun roleOf(id: String?): String? = members[id]?.role
    /** 프로필 사진 작은 것의 드라이브 id (없으면 null) */
    fun avatarOf(id: String?): String? = members[id]?.avatar?.t
    /** 일정 대화 AI 의 이름·프사 */
    val bot: com.vizney.calendar.domain.BotProfile get() = com.vizney.calendar.domain.BotProfile.of(members.values)
    val sortedCategories get() = categories.values.sortedBy { it.sort }
    /** 일정 카테고리가 하나뿐이면(혼자 쓰기 시작한 기본 상태) 일정마다 카테고리 이름을 적지 않는다 */
    val oneCategory: Boolean get() = categories.values.count { it.isEvent } <= 1
    val todoCategory: Category? get() = categories.values.firstOrNull { it.isTodo }
    /** 할 일은 각자 자기 것만 쓰고 체크한다(날짜 시트에서만) */
    val canWriteTodo: Boolean get() = me != null
    /** 상대 할 일도 볼지: 서버 설정(prefs.hidden)에 표시 문자열로 둔다(서버를 바꾸지 않으려고) */
    val showPartnerTodos: Boolean get() = PARTNER_TODOS in hidden
    /** 달력 위 탭으로 따로 보는 달력(직접 만든 것들, 순서대로): 기본 달력(tab 카테고리) · 체크 달력 · 생리 주기 */
    val calTabs: List<CalTab> by lazy { CalTabs.of(members.values, categories.values) }
    /** 그 카테고리가 기본 달력이면 그 탭 id, 아니면 빈 글(일정 달력) */
    fun tabOf(categoryId: String?): String = categories[categoryId]?.takeIf { it.tab && !it.isTodo }?.id.orEmpty()
    /** 내 달력에 보일 할 일 목록: 기본은 내 것만 */
    val visibleTodoLists: List<CalEvent> get() {
        val todo = todoCategory?.id ?: return emptyList()
        val showPartner = showPartnerTodos
        return events.values.filter { it.categoryId == todo && (it.createdBy == null || it.createdBy == userId || showPartner) }
    }
    val hidden: Set<String> get() = me?.prefs?.hidden?.toSet().orEmpty()
    /** 새 일정의 기본 카테고리: '함께' 일정 카테고리 */
    val defaultCategoryId: String? get() = sortedCategories.firstOrNull { it.isEvent && it.owner == "both" }?.id ?: sortedCategories.firstOrNull { it.isEvent }?.id
    val visibleEvents get() = me?.prefs?.hidden?.toSet().orEmpty().let { hidden -> events.values.filter { it.categoryId == null || it.categoryId !in hidden } }
    /** 알림 범위에서 끈 묶음(기본: 할 일 체크)을 뺀 알림 탭 기록 */
    val shownActivity: List<Activity> get() = activity.values.filter { Notify.wants(me?.prefs, Notify.groupOf(it.kind)) }
    val unseenActivity: Int get() {
        val seen = me?.prefs?.seenAt ?: ""
        return shownActivity.count { it.actorId != userId && it.createdAt > seen }
    }
}

/** 짝 해제 뒤 30일 동안 서버가 알려 주는 것 */
@Serializable
data class Ended(
    val coupleId: String = "",
    val endedAt: String = "",
    val purgeAt: String = "",
    val byMe: Boolean = false,
    /** 아직 되돌릴 수 있는지 */
    val restorable: Boolean = true,
    /** 짝이 먼저 되돌려 기다리고 있는지(누르면 바로 다시 함께) */
    val partnerRestored: Boolean = false,
)

sealed interface AuthState {
    data object Loading : AuthState
    data object LoggedOut : AuthState
    /** 로그인은 했지만 아직 캘린더가 없다: 새로 만들거나 초대 코드로 들어간다 */
    data class NeedCouple(val name: String, val taken: List<String>) : AuthState
    data object Ready : AuthState
}

/**
 * 서버와 이야기하는 쪽 (웹 sheetRepo.ts 와 같은 방식).
 * 읽기: 모든 데이터를 폰에 사본으로 두고 바로 그린다. 뒤에서 '바뀐 것만' 받아 맞춘다.
 * 쓰기: 사본과 화면을 먼저 바꾸고, 서버에는 뒤에서 차례대로 보낸다. 실패하면 서버 내용으로 되돌리고 알린다.
 */
object Repo {
    private lateinit var prefs: SharedPreferences
    private lateinit var cacheFile: File
    private lateinit var outDir: File
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private val _auth = MutableStateFlow<AuthState>(AuthState.Loading)
    val auth: StateFlow<AuthState> = _auth
    private val _data = MutableStateFlow<Snapshot?>(null)
    val data: StateFlow<Snapshot?> = _data
    private val _errors = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val errors: SharedFlow<String> = _errors
    private val _syncing = MutableStateFlow(false)
    val syncing: StateFlow<Boolean> = _syncing
    /** 짝에게 보낼 초대 코드. 두 사람이 다 들어왔거나 서버가 아직 모르면 null. */
    private val _invite = MutableStateFlow<String?>(null)
    val invite: StateFlow<String?> = _invite
    /** 방금 캘린더를 새로 만들었으면 초대 화면을 한 번 띄운다 */
    private val _inviteExpires = MutableStateFlow<String?>(null)
    /** 초대 코드가 끝나는 때(ISO). 모르면 null. */
    val inviteExpires: StateFlow<String?> = _inviteExpires
    /** 짝 해제 뒤 30일 동안의 정보 */
    private val _ended = MutableStateFlow<Ended?>(null)
    val ended: StateFlow<Ended?> = _ended
    private val _justCreated = MutableStateFlow(false)
    val justCreated: StateFlow<Boolean> = _justCreated
    /** 서버가 초대 코드·짝 해제·계정 삭제를 아는지(여러 커플 서버). 예전 서버면 그 메뉴를 숨긴다. */
    private val _multi = MutableStateFlow(false)
    val multi: StateFlow<Boolean> = _multi
    /** 지금 두 사람이 다 들어와 있는지(서버 me.couple.full). 모르면 null: 그때는 짝 줄이 있는지로 본다. */
    private val _full = MutableStateFlow<Boolean?>(null)
    val full: StateFlow<Boolean?> = _full
    /** 들어가기·나가기가 끝날 때마다 올린다. 그 전에 보낸 me 의 늦은 답은 버린다. */
    private var epoch = 0
    fun inviteShown() { _justCreated.value = false }

    var session: Session? = null
        private set
    val myId: String? get() = session?.userId

    fun init(context: Context) {
        prefs = context.getSharedPreferences("couple", Context.MODE_PRIVATE)
        cacheFile = File(context.filesDir, "cache.json")
        outDir = File(context.filesDir, "outbox").apply { mkdirs() }
        session = prefs.getString("session", null)?.let { runCatching { json.decodeFromString(Session.serializer(), it) }.getOrNull() }
        _multi.value = prefs.getBoolean("multi", false)
        Photos.init(context)
        TalkBox.init(context)
        scope.launch { start() }
    }

    private suspend fun start() {
        val s = session ?: run { _auth.value = AuthState.LoggedOut; return }
        // 사본은 일기·대화까지 다 들어 있어 크다. 화면 쪽에서 읽으면 그동안 앱도 위젯도 멈춰 있다
        val saved = withContext(Dispatchers.IO) { readCache(s.userId) }
        val left = withContext(Dispatchers.IO) { jobs.all() }
        if (session?.token != s.token) return
        box.resume(left, s.userId)
        if (saved?.me != null) {
            TalkBox.open(s.userId)
            if (session?.token != s.token) return
            // 사본이 있으면 서버(1~3초)를 기다리지 않고 바로 연다. 확인은 뒤에서.
            _data.value = saved
            _auth.value = AuthState.Ready
            scope.launch { checkMe(); pull() }
            return
        }
        checkMe(firstTime = true)
    }

    private fun noteMulti() {
        if (_multi.value) return
        _multi.value = true
        prefs.edit().putBoolean("multi", true).apply()
    }

    /**
     * 짝이 들어왔는지·되돌렸는지 바로 알 수 있게 다시 묻는다(초대 화면·시작 화면이 기다리는 동안 부른다).
     * 캘린더 안이면 바뀐 것을 받고, 여러 커플 서버면 지금 둘 다 있는지도 묻는다.
     */
    suspend fun refreshCouple() {
        if (session == null) return
        when (_auth.value) {
            AuthState.Ready -> { pull(); if (_multi.value) checkMe() }
            is AuthState.NeedCouple -> checkMe()
            else -> Unit
        }
    }

    private suspend fun checkMe(firstTime: Boolean = false) {
        try {
            val at = epoch
            val (member, taken) = try {
                val me = rpc("me").jsonObject
                if (at != epoch) return // 그사이 들어가거나 나갔다: 옛 답
                val m = me["member"]?.takeIf { it is JsonObject }?.let { json.decodeFromJsonElement(Member.serializer(), it) }
                // 새 서버: couple = {inviteCode, inviteExpiresAt, full, …}, ended = 짝 해제 뒤 30일. 예전 서버에는 없다.
                if (me.containsKey("couple") || me.containsKey("ended")) noteMulti()
                readCouple(me["couple"])
                _ended.value = (me["ended"] as? JsonObject)?.let { runCatching { json.decodeFromJsonElement(Ended.serializer(), it) }.getOrNull() }
                m to (me["taken"] as? JsonArray)?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty()
            } catch (e: ApiError) {
                throw e
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                throw ApiError("server_error", e.toString()) // 뜻밖의 답이어도 원만 돌지 않게
            }
            if (member == null) {
                // 짝 해제 등으로 캘린더가 없어졌으면 옛 사본도 지운다(다른 커플에 들어가도 섞이지 않게)
                cacheFile.delete()
                TalkBox.clear()
                box.clear()
                _auth.value = AuthState.NeedCouple(session?.name.orEmpty(), taken)
                _data.value = null
                return
            }
            if (_auth.value != AuthState.Ready) {
                _data.value = withContext(Dispatchers.IO) { readCache(member.userId) } ?: Snapshot(member.userId)
                _auth.value = AuthState.Ready
                pull()
            }
        } catch (e: ApiError) {
            if (firstTime) {
                val saved = session?.let { withContext(Dispatchers.IO) { readCache(it.userId) } }
                if (e.code == "network" && saved != null) {
                    _data.value = saved
                    _auth.value = AuthState.Ready
                } else if (session != null) {
                    _auth.value = AuthState.LoggedOut
                    if (e.code != "not_authenticated") _errors.tryEmit(e.message ?: "")
                }
            }
        }
    }

    // ---- 로그인 ----

    /** 카카오 SDK 가 준 액세스 토큰을 서버가 확인하고 우리 앱 로그인 토큰을 준다 */
    // 로그인·가입은 화면(로그인 화면)이 사라져도 끝까지 가도록 앱 범위(scope)에서 돈다.
    // 화면의 코루틴에서 돌리면 상태가 바뀌어 화면이 사라지는 순간 취소되어 원만 돌고 멈췄다.
    suspend fun loginWithKakaoToken(accessToken: String) = scope.async { doLogin(accessToken) }.await()

    private suspend fun doLogin(accessToken: String) {
        val d = try {
            Api.call("loginKakaoToken", buildJsonObject { put("accessToken", accessToken) }).jsonObject
        } catch (e: ApiError) {
            throw if (e.code == "login_failed") ApiError("app_login_server") else e
        }
        val user = d["user"]!!.jsonObject
        val s = Session(d["token"]!!.jsonPrimitive.content, user["id"]!!.jsonPrimitive.content, user["name"]?.jsonPrimitive?.contentOrNull.orEmpty())
        session = s
        prefs.edit().putString("session", json.encodeToString(Session.serializer(), s)).apply()
        box.resume(withContext(Dispatchers.IO) { jobs.all() }, s.userId)
        checkMe(firstTime = true)
        Push.register()
    }

    // ---- 커플 만들기·초대 코드로 들어가기 ----
    // 새 서버 함수(createCouple·joinCouple)가 아직 없으면(unknown_function) 예전 join 으로 남은 자리에 들어간다.

    /** 새 캘린더를 만들고 나를 첫 사람으로. 혼자 바로 쓰게 달력으로 간다(초대는 설정 → 함께 쓸 사람 초대하기). */
    suspend fun createCouple(name: String) = scope.async {
        tickets.clear()
        val d = try {
            rpc("createCouple", buildJsonObject { put("name", name) }).jsonObject
        } catch (e: ApiError) {
            if (e.code != "unknown_function") throw e
            return@async legacyJoin(name)
        }
        noteMulti()
        readCouple(d["couple"])
        enter(json.decodeFromJsonElement(Member.serializer(), d["member"]!!), created = false)
    }.await()

    /**
     * 받은 초대 코드로 그 캘린더에 들어간다. 혼자 쓰던 캘린더가 있으면 solo 로 쓰던 것을 어떻게 할지:
     * "bring"(가져가기) | "leave"(두고 가기. 서버가 보관해 두고 연결을 해제하면 다시 쓴다)
     */
    suspend fun joinCouple(code: String, name: String, solo: String? = null) = scope.async {
        tickets.clear()
        commitAllDeletes()
        box.idle() // 쓰던 캘린더에 못 보낸 것이 있으면 먼저
        val d = try {
            rpc("joinCouple", buildJsonObject { put("code", com.vizney.calendar.Brand.normalizeInvite(code)); put("name", name); if (solo != null) put("solo", solo) }).jsonObject
        } catch (e: ApiError) {
            if (e.code != "unknown_function") throw e
            return@async legacyJoin(name)
        }
        // 혼자 쓰던 캘린더의 사본이 섞이지 않게 처음부터 다시 받는다
        box.clear()
        noteMulti()
        readCouple(d["couple"])
        enter(json.decodeFromJsonElement(Member.serializer(), d["member"]!!), created = false)
    }.await()

    /** 설정의 '짝 초대하기': 새 코드를 받는다 */
    suspend fun newInviteCode(): String? = scope.async {
        val d = rpc("newInviteCode").jsonObject
        readCouple(d)
        _invite.value
    }.await()

    private fun readCouple(c: JsonElement?) {
        if (c is JsonNull) {
            // 캘린더가 없다(짝 해제 뒤 등)
            _invite.value = null
            _inviteExpires.value = null
            _full.value = null
            return
        }
        val o = c as? JsonObject ?: return
        _invite.value = o["inviteCode"]?.jsonPrimitive?.contentOrNull
        _inviteExpires.value = o["inviteExpiresAt"]?.jsonPrimitive?.contentOrNull
        // newInviteCode 의 답에는 full 이 없다: 그때는 그대로 둔다
        o["full"]?.jsonPrimitive?.contentOrNull?.let { _full.value = it == "true" }
    }

    /** 짝 해제: 두 사람 모두 바로 이 캘린더에서 나가고, 30일 동안 내보내기·되돌리기를 할 수 있다 */
    suspend fun leaveCouple() = scope.async {
        rpc("leaveCouple")
        epoch++
        // 서버에 다시 묻지 못해도(인터넷 끊김) 바로 시작 화면으로 나간다
        cacheFile.delete()
        TalkBox.clear()
        _auth.value = AuthState.NeedCouple(session?.name.orEmpty(), emptyList())
        _data.value = null
        readCouple(JsonNull)
        checkMe() // 내보내기·되돌리기 안내(ended)를 받아 온다
    }.await()

    /** 30일 안에 되돌리기: 먼저 부른 사람은 옛 캘린더로 돌아가 초대 코드를 받고, 짝이 먼저 되돌렸으면 바로 다시 함께 */
    suspend fun restoreCouple() = scope.async {
        tickets.clear()
        val d = rpc("restoreCouple").jsonObject
        readCouple(d["couple"])
        val joined = d["joined"]?.jsonPrimitive?.contentOrNull == "true"
        _ended.value = null
        cacheFile.delete()
        TalkBox.clear()
        epoch++
        checkMe(firstTime = true)
        _justCreated.value = !joined
    }.await()

    /** 내보내기: 서버가 준 JSON 그대로 */
    suspend fun exportData(): String = scope.async { rpc("exportData").toString() }.await()

    /** 계정 삭제: 서버가 내 정보·세션을 지우고 카카오 연결을 끊는다. 폰의 사본도 지운다. */
    suspend fun deleteAccount() = scope.async {
        rpc("deleteAccount")
        withContext(Dispatchers.Main) { dropSession() }
    }.await()

    private suspend fun legacyJoin(name: String) {
        val taken = (_auth.value as? AuthState.NeedCouple)?.taken.orEmpty()
        val role = listOf("husband", "wife").firstOrNull { it !in taken } ?: throw ApiError("couple_full")
        val m = json.decodeFromJsonElement(Member.serializer(), rpc("join", buildJsonObject { put("role", role); put("name", name) }))
        enter(m, created = false) // 예전 서버에는 초대 코드가 없어 초대 화면을 띄우지 않는다
    }

    private suspend fun enter(m: Member, created: Boolean) {
        epoch++
        TalkBox.clear()
        _data.value = Snapshot(m.userId, members = mapOf(m.userId to m))
        _justCreated.value = created
        _auth.value = AuthState.Ready
        pull()
        Push.register()
    }

    /** 아직 서버에 못 보낸 저장 수(로그아웃하면 사라진다) */
    val unsent: Int get() = box.size

    /** 로그아웃: 이 폰의 알림 주소도 서버에서 지워 더는 알림이 오지 않게 한다 */
    suspend fun signOut() = scope.async {
        commitAllDeletes()
        withTimeoutOrNull(8_000) { box.idle() }
        withTimeoutOrNull(8_000) { Push.token()?.let { t -> runCatching { rpc("removePush", buildJsonObject { put("fcmToken", t) }) } } }
        box.clear()
        runCatching { rpc("logout") }
        dropSession()
    }.await()

    private fun dropSession() {
        session = null
        tickets.clear()
        trashed.values.forEach { it.job.cancel() }
        trashed.clear()
        held.clear()
        box.forget() // 못 보낸 저장은 폰에 남겨 두고, 같은 사람이 다시 로그인하면 이어서 보낸다
        prefs.edit().remove("session").apply()
        cacheFile.delete()
        TalkBox.clear()
        _data.value = null
        _invite.value = null
        _inviteExpires.value = null
        _ended.value = null
        _full.value = null
        _justCreated.value = false
        epoch++
        _auth.value = AuthState.LoggedOut
    }

    private suspend fun rpc(fn: String, p: JsonObject = JsonObject(emptyMap())): JsonElement {
        val s = session ?: throw ApiError("not_authenticated")
        try {
            return Api.call(fn, p, s.token)
        } catch (e: ApiError) {
            if (e.code == "not_authenticated") withContext(Dispatchers.Main) { dropSession() }
            throw e
        }
    }

    /** 덧붙인 기능(server/features/)을 부른다: AI 등. 오류는 ApiError(message = 한국어 문장) */
    suspend fun callFn(fn: String, p: JsonObject = JsonObject(emptyMap())): JsonElement = rpc(fn, p)

    // ---- 사본 ----

    private fun readCache(userId: String): Snapshot? = runCatching {
        if (!cacheFile.exists()) null
        else json.decodeFromString(Snapshot.serializer(), cacheFile.readText()).takeIf { it.userId == userId }
    }.getOrNull()

    private var saveJob: Job? = null
    private fun saveSoon() {
        saveJob?.cancel()
        saveJob = scope.launch {
            delay(300)
            // '되돌리기'를 기다리는 일정은 아직 서버에 있다: 사본에는 남겨 두어, 그대로 꺼져도 어긋나지 않게
            val snap = _data.value?.let { s -> s.copy(events = s.events + trashed.values.associate { it.event.id to it.event }, comments = s.comments + trashed.values.flatMap { it.comments }.associateBy { it.id }) } ?: return@launch
            withContext(Dispatchers.IO) {
                val tmp = File(cacheFile.path + ".tmp")
                tmp.writeText(json.encodeToString(Snapshot.serializer(), snap))
                tmp.renameTo(cacheFile)
            }
        }
    }

    private fun edit(fn: (Snapshot) -> Snapshot) {
        _data.update { it?.let(fn) }
        saveSoon()
    }

    // ---- 동기화 ----

    private val pullLock = Mutex()
    /** 지운 뒤 '되돌리기'를 기다리는 줄 */
    private val held = HashSet<String>()
    /** 보내는 중이거나 붙잡아 둔 줄: 서버 사본이 덮지 않는다 */
    private fun mine(key: String) = box.has(key) || key in held

    suspend fun pull() {
        if (session == null || _auth.value != AuthState.Ready) return
        if (pullLock.isLocked) return
        pullLock.withLock {
            _syncing.value = true
            try {
                val since = _data.value?.rev ?: 0
                val res = rpc("sync", buildJsonObject { put("since", since) }).jsonObject
                merge(res, since == 0L)
            } catch (e: ApiError) {
                // 인터넷이 없으면 사본으로 계속 본다. 캘린더에서 빠졌으면(짝 해제) 처음 화면으로.
                if (e.code == "not_member") scope.launch { checkMe() }
            } finally {
                _syncing.value = false
            }
        }
    }

    /** 알림을 받았을 때: 이미 받아 오던 중이면 그 답에는 새 말이 없을 수 있으니 끝나기를 기다렸다가 한 번 더 받는다 */
    suspend fun pullFresh() {
        pullLock.withLock { }
        pull()
    }

    private fun <T> rows(res: JsonObject, table: String, ser: KSerializer<T>): List<T> =
        (res["changes"]?.jsonObject?.get(table) as? JsonArray)?.mapNotNull { runCatching { json.decodeFromJsonElement(ser, it) }.getOrNull() }.orEmpty()

    private fun gone(res: JsonObject, table: String): List<String> =
        (res["deleted"]?.jsonObject?.get(table) as? JsonArray)?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty()

    private fun <T> mergeTable(old: Map<String, T>, table: String, full: Boolean, changed: List<T>, removed: List<String>, key: (T) -> String): Map<String, T> {
        val out = if (full) old.filterKeys { mine("$table:$it") }.toMutableMap() else old.toMutableMap()
        for (r in changed) {
            val k = key(r)
            if (!mine("$table:$k")) out[k] = r
        }
        for (id in removed) if (!mine("$table:$id")) out.remove(id)
        return out
    }

    private fun merge(res: JsonObject, full: Boolean) {
        val rev = res["rev"]?.jsonPrimitive?.longOrNull ?: 0
        // 짝이 들어오거나 나갔을 수 있다: 지금 둘 다 있는지(me.couple.full)를 다시 묻는다
        if (!full && _multi.value && (rows(res, "members", Member.serializer()).isNotEmpty() || gone(res, "members").isNotEmpty())) scope.launch { checkMe() }
        edit { s ->
            s.copy(
                rev = maxOf(s.rev, rev),
                members = mergeTable(s.members, "members", full, rows(res, "members", Member.serializer()), gone(res, "members")) { it.userId },
                categories = mergeTable(s.categories, "categories", full, rows(res, "categories", Category.serializer()), gone(res, "categories")) { it.id },
                events = mergeTable(s.events, "events", full, rows(res, "events", CalEvent.serializer()), gone(res, "events")) { it.id },
                comments = mergeTable(s.comments, "comments", full, rows(res, "comments", Comment.serializer()), gone(res, "comments")) { it.id },
                memos = mergeTable(s.memos, "memos", full, rows(res, "memos", Memo.serializer()), gone(res, "memos")) { it.id },
                activity = mergeTable(s.activity, "activity", full, rows(res, "activity", Activity.serializer()), gone(res, "activity")) { it.id },
                diary = mergeTable(s.diary, "diary", full, rows(res, "diary", DiaryPost.serializer()), gone(res, "diary")) { it.id },
            )
        }
    }

    // ---- 뒤에서 보내기 ----

    /** 저장 하나에 파일 하나(outbox/{id}.json). 이름에 순서가 들어 있다 */
    private val jobs = object : JobStore {
        override fun all(): List<OutJob> = outDir.listFiles { f -> f.name.endsWith(".json") }.orEmpty().sortedBy { it.name }.mapNotNull { f ->
            runCatching { json.decodeFromString(OutJob.serializer(), f.readText()) }.getOrElse { f.delete(); null }
        }
        override fun put(j: OutJob) {
            runCatching {
                val tmp = File(outDir, "${j.id}.tmp")
                tmp.writeText(json.encodeToString(OutJob.serializer(), j))
                tmp.renameTo(File(outDir, "${j.id}.json"))
            }
        }
        override fun del(id: String) { File(outDir, "$id.json").delete() }
    }

    private val box = Outbox(
        scope, jobs,
        run = { rpc(it.fn, it.p) },
        codeOf = { (it as? ApiError)?.code ?: "server_error" },
        done = { j, d, last ->
            // 그사이 같은 것을 또 바꿨으면(빠르게 여러 번 누름) 늦게 온 옛 답으로 화면을 되돌리지 않는다
            if (last) runCatching { answered(j.fn, d) }
            pullSoon()
        },
        failed = { _, code ->
            if (session != null) {
                _errors.tryEmit("${errorText(code)} 방금 바꾼 내용은 저장되지 않았어요.")
                edit { it.copy(rev = 0) } // 다음 동기화에서 전부 다시 받아 서버 내용으로 맞춘다
                pullSoon()
            }
        },
        waiting = { on ->
            _errors.tryEmit(if (on) "인터넷이 끊겼어요. 바꾼 내용은 연결되면 저절로 저장돼요." else "밀려 있던 내용을 모두 저장했어요.")
        },
    )

    /** 서버의 답(저장된 모습)을 사본에 넣는다 */
    private fun answered(fn: String, d: JsonElement) {
        if (d !is JsonObject) return
        fun <T> row(ser: KSerializer<T>) = json.decodeFromJsonElement(ser, d)
        when (fn) {
            "saveEvent" -> row(CalEvent.serializer()).let { r -> edit { it.copy(events = it.events + (r.id to r)) } }
            "saveCategory" -> row(Category.serializer()).let { r -> edit { it.copy(categories = it.categories + (r.id to r)) } }
            "saveMemo" -> row(Memo.serializer()).let { r -> edit { it.copy(memos = it.memos + (r.id to r)) } }
            "addComment", "toggleReaction" -> row(Comment.serializer()).let { r -> edit { it.copy(comments = it.comments + (r.id to r)) } }
            "saveDiary", "likeDiary", "commentDiary", "deleteDiaryComment" -> row(DiaryPost.serializer()).let { r -> edit { it.copy(diary = it.diary + (r.id to r)) } }
        }
    }

    private var pullJob: Job? = null
    private fun pullSoon() {
        pullJob?.cancel()
        pullJob = scope.launch { delay(400); scope.launch { pull() } }
    }

    /** 인터넷이 다시 연결됐다: 밀린 저장을 바로 보내고 바뀐 것을 받는다 */
    fun online() {
        // 연결을 알려 주는 곳은 다른 스레드다: 줄은 늘 scope 에서만 만진다
        scope.launch {
            if (session == null) return@launch
            box.kick()
            pull()
        }
    }

    /** 사본은 이미 고쳤다. 서버에 차례대로 보낸다(domain/Outbox.kt) */
    private fun send(keys: List<String>, fn: String, p: JsonObject) {
        val uid = session?.userId ?: return
        box.add(OutJob(Outbox.jobId(), uid, fn, p, keys))
    }

    private inline fun <reified T> enc(ser: KSerializer<T>, v: T) = json.encodeToJsonElement(ser, v)

    // ---- 일정 ----

    /**
     * base = 고치기 시작할 때의 모습(편집 화면이 넘긴다. 없으면 지금 사본). 서버가 그 뒤 상대가 바꾼 것과 합쳐
     * 서로의 준비물·체크가 지워지지 않는다. 합친 결과는 답으로 와서 사본에 들어간다.
     */
    fun saveEvent(e: CalEvent, base: CalEvent? = null): CalEvent {
        val prev = _data.value?.events?.get(e.id)
        val from = base ?: prev
        val now = Dates.nowIso()
        val local = e.copy(createdBy = prev?.createdBy ?: myId, createdAt = prev?.createdAt?.ifBlank { null } ?: now, updatedBy = myId, updatedAt = now)
        edit { it.copy(events = it.events + (local.id to local)) }
        send(listOf("events:${e.id}"), "saveEvent", buildJsonObject { put("event", enc(CalEvent.serializer(), local)); put("base", if (from == null) JsonNull else enc(CalEvent.serializer(), from)) })
        return local
    }

    /** 일정을 고른 날들에 그대로 복사한다(시간·카테고리·메모·준비물 그대로, 준비물 체크는 풀고 새 id) */
    fun copyEventTo(srcId: String, dates: List<String>): Int {
        val src = _data.value?.events?.get(srcId) ?: return 0
        val span = Dates.diffDays(src.endDate, src.startDate)
        for (d in dates.distinct().sorted()) {
            saveEvent(
                Lunar.withLunar(src.copy(
                    id = Dates.newId(), startDate = d, endDate = Dates.addDays(d, span),
                    checklist = src.checklist.map { it.copy(id = Dates.newId(), done = false, doneBy = null) },
                    lunarMonth = null, lunarDay = null, lunarLeap = false,
                    skipDates = emptyList(), repeatUntil = src.repeatUntil?.takeIf { it >= d },
                    sourceUid = null, createdBy = null, createdAt = "", updatedBy = null, updatedAt = "",
                )),
            )
        }
        return dates.distinct().size
    }

    fun deleteEvent(id: String) {
        val comments = _data.value?.comments?.values?.filter { it.eventId == id }.orEmpty()
        edit { s -> s.copy(events = s.events - id, comments = s.comments - comments.map { it.id }.toSet()) }
        send(listOf("events:$id") + comments.map { "comments:${it.id}" }, "deleteEvent", buildJsonObject { put("id", id) })
    }

    // ---- 되돌릴 수 있게 지우기 ----
    // 화면(사본)에서는 바로 빼고, 서버에는 '되돌리기' 안내가 사라진 뒤에 보낸다.
    // 서버에서 지우면 대화도 지워지고 상대에게 '지웠어요' 알림이 가서, 되돌리기는 보내기 전에만 한다.

    class Trashed(val event: CalEvent, val comments: List<Comment>, val job: Job)
    private val trashed = HashMap<String, Trashed>()
    /** 방금 지운 일정(id, 안내 문구). 화면 아래 '되돌리기' 안내를 띄운다. */
    private val _undo = MutableSharedFlow<Pair<String, String>>(extraBufferCapacity = 8)
    val undo: SharedFlow<Pair<String, String>> = _undo
    private const val UNDO_MS = 8_000L

    fun deleteEventUndoable(id: String) {
        val s = _data.value ?: return
        val e = s.events[id] ?: return
        val comments = s.comments.values.filter { it.eventId == id }
        // 보내기 전까지 동기화가 지운 일정을 다시 그리지 않게 붙잡아 둔다
        held += trashKeys(e, comments)
        edit { it.copy(events = it.events - id, comments = it.comments - comments.map { c -> c.id }.toSet()) }
        // 안내가 늦게 뜨거나 놓쳐도 잠시 뒤에는 서버에 보낸다
        trashed[id] = Trashed(e, comments, scope.launch { delay(UNDO_MS); commitDelete(id) })
        val msg = if (e.repeat != "none") "반복 일정 '${e.title}'을 모두 지웠어요" else "'${e.title}' 일정을 지웠어요"
        _undo.tryEmit(id to msg)
    }

    /** 반복 일정을 이 날만·이 날부터 뒤로·모두 지운다. 통째로 지울 때만 '되돌리기' 안내가 뜬다 */
    fun removeEvent(id: String, date: String, scope: RepeatEdit.Scope) {
        val e = _data.value?.events?.get(id) ?: return
        val next = if (e.repeat == "none") null else RepeatEdit.remove(e, date, scope)
        if (next == null) { deleteEventUndoable(id); return }
        saveEvent(next)
        _trimmed.tryEmit(e to next)
    }

    /** 방금 회차만 뺀 반복 일정(빼기 전, 뺀 뒤). 화면 아래 '되돌리기' 안내를 띄운다 */
    private val _trimmed = MutableSharedFlow<Pair<CalEvent, CalEvent>>(extraBufferCapacity = 8)
    val trimmed: SharedFlow<Pair<CalEvent, CalEvent>> = _trimmed

    /** 뺀 회차를 되돌린다(그사이 바뀐 다른 것은 그대로) */
    fun undoTrim(before: CalEvent) {
        val now = _data.value?.events?.get(before.id) ?: return
        saveEvent(now.copy(skipDates = before.skipDates, repeatUntil = before.repeatUntil))
    }

    fun undoDelete(id: String) {
        val t = trashed.remove(id) ?: return
        t.job.cancel()
        held -= trashKeys(t.event, t.comments).toSet()
        edit { s -> s.copy(events = s.events + (t.event.id to t.event), comments = s.comments + t.comments.associateBy { it.id }) }
    }

    fun commitDelete(id: String) {
        val t = trashed.remove(id) ?: return
        t.job.cancel()
        val keys = trashKeys(t.event, t.comments)
        held -= keys.toSet()
        send(keys, "deleteEvent", buildJsonObject { put("id", id) })
        saveSoon()
    }

    // ---- 휴지통 (서버 features/trash.js) ----

    /** 지운 일정·메모·일기 목록. 기다리던 지우기·저장을 먼저 서버에 보낸 뒤 받는다. */
    suspend fun listTrash(): List<com.vizney.calendar.domain.TrashItem> {
        commitAllDeletes()
        box.idle()
        return json.decodeFromJsonElement(com.vizney.calendar.domain.TrashList.serializer(), rpc("listTrash", JsonObject(emptyMap()))).items
    }

    /** 되살리기: 지울 때 모습 그대로 돌아오고, 바로 받아 온다 */
    suspend fun restoreTrash(id: String) {
        rpc("restoreTrash", buildJsonObject { put("id", id) })
        pull()
    }

    /** 영구 삭제(사진까지) */
    suspend fun purgeTrash(id: String) {
        rpc("purgeTrash", buildJsonObject { put("id", id) })
    }

    /** 앱을 벗어날 때: 기다리던 지우기를 모두 서버에 보낸다(앱이 닫혀도 사본과 서버가 어긋나지 않게) */
    fun commitAllDeletes() = trashed.keys.toList().forEach { commitDelete(it) }

    private fun trashKeys(e: CalEvent, comments: List<Comment>) = listOf("events:${e.id}") + comments.map { "comments:${it.id}" }

    // ---- 대화 ----

    fun addComment(eventId: String, body: String, photos: List<DiaryPhoto> = emptyList(), file: ChatFile? = null, video: ChatVideo? = null) {
        val c = Comment(id = Dates.newId(), eventId = eventId, authorId = myId, body = body, createdAt = Dates.nowIso(), photos = photos, file = file, video = video)
        edit { it.copy(comments = it.comments + (c.id to c)) }
        send(listOf("comments:${c.id}"), "addComment", buildJsonObject {
            put("id", c.id); put("eventId", eventId); put("body", body)
            if (photos.isNotEmpty()) put("photos", JsonArray(photos.map { enc(DiaryPhoto.serializer(), it) }))
            if (file != null) put("file", enc(ChatFile.serializer(), file))
            if (video != null) put("video", enc(ChatVideo.serializer(), video))
        })
    }

    /** AI 말의 준비물을 그 일정 준비물에 넣는다(이미 있는 이름은 건너뜀). 서버 addPrepItems */
    fun addPrepItems(commentId: String) {
        val c = _data.value?.comments?.get(commentId) ?: return
        if (!c.bot || c.items.isEmpty() || c.itemsAdded) return
        edit { s ->
            val e = s.events[c.eventId]
            val have = e?.checklist?.map { it.text.trim().lowercase() }?.toSet() ?: emptySet()
            val add = c.items.filter { it.trim().lowercase() !in have }.map { ChecklistItem(id = Dates.newId(), text = it, done = false, doneBy = null) }
            val events = if (e != null && add.isNotEmpty()) s.events + (e.id to e.copy(checklist = e.checklist + add)) else s.events
            s.copy(events = events, comments = s.comments + (c.id to c.copy(itemsAdded = true)))
        }
        send(listOf("comments:$commentId", "events:${c.eventId}"), "addPrepItems", buildJsonObject { put("commentId", commentId) })
    }

    fun deleteComment(id: String) {
        edit { it.copy(comments = it.comments - id) }
        send(listOf("comments:$id"), "deleteComment", buildJsonObject { put("id", id) })
    }

    fun toggleReaction(commentId: String, emoji: String) {
        val uid = myId ?: return
        val has = _data.value?.comments?.get(commentId)?.reactions?.any { it.userId == uid && it.emoji == emoji } ?: return
        edit { s ->
            val c = s.comments[commentId] ?: return@edit s
            val next = if (has) c.reactions.filterNot { it.userId == uid && it.emoji == emoji } else c.reactions + Reaction(uid, emoji)
            s.copy(comments = s.comments + (commentId to c.copy(reactions = next)))
        }
        send(listOf("comments:$commentId"), "toggleReaction", buildJsonObject { put("commentId", commentId); put("emoji", emoji); put("on", !has) })
    }

    // ---- 메모 ----

    /** base = 고치기 시작할 때의 모습(saveEvent 와 같다) */
    fun saveMemo(m: Memo, base: Memo? = null) {
        val prev = _data.value?.memos?.get(m.id)
        val from = base ?: prev
        val now = Dates.nowIso()
        val local = m.copy(createdBy = prev?.createdBy ?: myId, createdAt = prev?.createdAt?.ifBlank { null } ?: now, updatedAt = now)
        edit { it.copy(memos = it.memos + (local.id to local)) }
        send(listOf("memos:${m.id}"), "saveMemo", buildJsonObject { put("memo", enc(Memo.serializer(), local)); put("base", if (from == null) JsonNull else enc(Memo.serializer(), from)) })
    }

    fun deleteMemo(id: String) {
        edit { it.copy(memos = it.memos - id) }
        send(listOf("memos:$id"), "deleteMemo", buildJsonObject { put("id", id) })
    }

    // ---- 카테고리·내 설정 ----

    fun saveCategory(c: Category) {
        edit { it.copy(categories = it.categories + (c.id to c)) }
        send(listOf("categories:${c.id}"), "saveCategory", buildJsonObject { put("category", enc(Category.serializer(), c)) })
    }

    fun deleteCategory(id: String, moveTo: String) {
        val moved = _data.value?.events?.values?.filter { it.categoryId == id }.orEmpty()
        edit { s -> s.copy(categories = s.categories - id, events = s.events + moved.associate { it.id to it.copy(categoryId = moveTo) }) }
        send(listOf("categories:$id") + moved.map { "events:${it.id}" }, "deleteCategory", buildJsonObject { put("id", id); put("moveTo", moveTo) })
    }

    // ---- 탭 달력·스티커: 서버와 같은 규칙(domain/CalTabs.kt)으로 화면을 먼저 바꾸고 뒤에서 차례대로 보낸다 ----

    /** 탭 달력 목록을 다시 쓸 때 기본 달력(tab 카테고리) 자리를 잃지 않게 같이 넘기는 카테고리 */
    private val cats: Collection<Category> get() = _data.value?.categories?.values.orEmpty()

    private fun editMembers(fn: String, p: JsonObject, change: (Collection<Member>, String) -> List<Member>) {
        val uid = myId ?: return
        val changed = change(_data.value?.members?.values ?: return, uid)
        if (changed.isEmpty()) return
        edit { s -> s.copy(members = s.members + changed.associateBy { it.userId }) }
        send(changed.map { "members:${it.userId}" }, fn, p)
    }

    private fun days(list: List<String>) = JsonArray(list.map { JsonPrimitive(it) })

    /** 탭 달력에 날짜 넣고 빼기. item = 찍을 것 id(없으면 첫 번째 것에 넣고, 빼기는 무엇이 찍혀 있든). 각자 쓰는 달력은 내 것에만 */
    fun setCalDays(id: String, add: List<String> = emptyList(), remove: List<String> = emptyList(), item: String? = null) {
        val p = buildJsonObject { put("id", id); if (item != null) put("item", item); put("add", days(add)); put("remove", days(remove)) }
        editMembers("setCalDays", p) { members, uid ->
            CalTabs.editDays(members, uid, id, item, add, remove, Dates.today())
        }
    }

    /** 일정 달력의 날짜 스티커 하나 붙이고 떼기(누가 붙였든 뗄 수 있다) */
    fun setSticker(date: String, emoji: String, on: Boolean) =
        editMembers("setSticker", buildJsonObject { put("date", date); put("emoji", emoji); put("on", on) }) { members, uid -> CalTabs.editSticker(members, uid, date, emoji, on) }

    /** 달력 만들기·고치기. tab 은 CalTabs.clean 을 거친 것(서버도 같은 규칙으로 다듬는다). 기본 달력은 탭 줄에서 숨기기만 여기서 바꾼다 */
    fun saveCalTab(tab: CalTab) =
        editMembers("saveCalTab", buildJsonObject { put("tab", enc(CalTab.serializer(), tab)) }) { members, uid -> CalTabs.save(members, uid, tab, Dates.nowIso(), cats) }

    fun orderCalTabs(ids: List<String>) =
        editMembers("orderCalTabs", buildJsonObject { put("ids", days(ids)) }) { members, uid -> CalTabs.order(members, uid, ids, Dates.nowIso(), cats) }

    /** 체크 달력·생리 달력 지우기(기본 달력은 deleteCategory 로) */
    fun deleteCalTab(id: String) =
        editMembers("deleteCalTab", buildJsonObject { put("id", id) }) { members, uid -> CalTabs.delete(members, uid, id, Dates.nowIso(), cats) }

    fun savePrefs(prefs: MemberPrefs) {
        val uid = myId ?: return
        edit { s -> s.members[uid]?.let { s.copy(members = s.members + (uid to it.copy(prefs = prefs))) } ?: s }
        send(listOf("members:$uid"), "savePrefs", buildJsonObject { put("prefs", enc(MemberPrefs.serializer(), prefs)) })
    }

    /** 프로필 사진을 고른 사진으로 바꾼다(올리기까지 기다림). null 이면 뺀다. */
    suspend fun saveAvatar(avatar: com.vizney.calendar.domain.Avatar?) {
        val uid = myId ?: return
        val saved = json.decodeFromJsonElement(
            Member.serializer(),
            rpc("saveAvatar", buildJsonObject { put("avatar", if (avatar == null) kotlinx.serialization.json.JsonNull else enc(com.vizney.calendar.domain.Avatar.serializer(), avatar)) }),
        )
        edit { s -> s.copy(members = s.members + (uid to saved)) }
    }

    /** 부르는 이름(애칭) 바꾸기. 짝 화면·알림에 이 이름으로 보이고, 내 이름을 딴 카테고리도 서버가 같이 바꾼다. */
    suspend fun saveName(name: String) {
        val uid = myId ?: return
        val res = rpc("saveName", buildJsonObject { put("name", name) }).jsonObject
        val saved = json.decodeFromJsonElement(Member.serializer(), res["member"] ?: return)
        edit { s -> s.copy(members = s.members + (uid to saved)) }
        res["couple"]?.let { if (it is JsonObject) readCouple(it) }
        runCatching { pull() }
    }

    /** 알림 받을 범위 하나 켜고 끄기(나한테만) */
    fun setNotify(group: String, on: Boolean) {
        val me = _data.value?.me ?: return
        savePrefs(me.prefs.copy(notify = Notify.with(me.prefs, group, on)))
    }

    fun markActivitySeen() {
        val snap = _data.value ?: return
        val me = snap.me ?: return
        val latest = snap.shownActivity.maxOfOrNull { it.createdAt } ?: return
        if ((me.prefs.seenAt ?: "") >= latest) return // 이미 다 봤으면 저장하지 않는다
        val now = Dates.nowIso()
        savePrefs(me.prefs.copy(seenAt = if (now > latest) now else latest))
    }

    // ---- 할 일 (날짜별 체크리스트) ----

    fun addTodo(date: String, text: String) {
        val snap = _data.value ?: return
        // 할 일 카테고리가 없으면 숨은 카테고리로 하나 만든다(화면에는 카테고리로 보이지 않는다)
        val cat = snap.todoCategory ?: Category(
            id = Dates.newId().replace("-", "").take(16), name = "할 일", color = "gray", owner = "both", kind = "todo", notify = false,
            sort = (snap.categories.values.maxOfOrNull { it.sort } ?: 0) + 1,
        ).also { saveCategory(it) }
        val item = com.vizney.calendar.domain.ChecklistItem(Dates.newId(), text)
        val existing = snap.events.values.firstOrNull { it.categoryId == cat.id && it.startDate == date && it.createdBy == myId }
        if (existing != null) saveEvent(existing.copy(checklist = existing.checklist + item))
        else saveEvent(CalEvent(id = Dates.newId(), title = "할 일", categoryId = cat.id, startDate = date, endDate = date, checklist = listOf(item)))
    }

    /** 일정에 준비물 한 줄 더하기: 편집에 들어가지 않고 일정 방에서 바로(2026-12-24 사용자) */
    fun addCheck(eventId: String, text: String) {
        val e = _data.value?.events?.get(eventId) ?: return
        val t = text.trim().take(200)
        if (t.isNotEmpty()) saveEvent(e.copy(checklist = e.checklist + com.vizney.calendar.domain.ChecklistItem(Dates.newId(), t)))
    }

    /** 할 일·준비물 하나 지우기. 할 일은 그 날 목록이 비면 목록(일정)째 지운다. 일정은 준비물이 비어도 그대로 둔다. */
    fun removeTodo(eventId: String, itemId: String) {
        val snap = _data.value ?: return
        val e = snap.events[eventId] ?: return
        val rest = e.checklist.filter { it.id != itemId }
        if (rest.isEmpty() && snap.categories[e.categoryId]?.isTodo == true) deleteEvent(e.id) else saveEvent(e.copy(checklist = rest))
    }

    /** 할 일·준비물 글자 고치기. 비우면 지운다. */
    fun renameTodo(eventId: String, itemId: String, text: String) {
        val e = _data.value?.events?.get(eventId) ?: return
        val t = text.trim().take(200)
        if (t.isEmpty()) { removeTodo(eventId, itemId); return }
        if (e.checklist.none { it.id == itemId && it.text != t }) return
        saveEvent(e.copy(checklist = e.checklist.map { if (it.id == itemId) it.copy(text = t) else it }))
    }

    /** 방금 미룬 할 일. 화면 아래 '되돌리기' 안내를 띄운다 */
    private val _moved = MutableSharedFlow<TodoMoved>(extraBufferCapacity = 8)
    val moved: SharedFlow<TodoMoved> = _moved

    /** 할 일 하나를 다른 날로 */
    fun moveTodo(itemId: String, to: String) {
        applyMove(itemId, to)?.let { _moved.tryEmit(it) }
    }

    fun undoMove(m: TodoMoved) {
        applyMove(m.itemId, m.from, m.index)
    }

    private fun applyMove(itemId: String, to: String, index: Int? = null): TodoMoved? {
        val snap = _data.value ?: return null
        val cat = snap.todoCategory?.id ?: return null
        val src = snap.events.values.firstOrNull { e -> e.categoryId == cat && e.checklist.any { it.id == itemId } } ?: return null
        val plan = TodoMove.plan(snap.events.values, src, itemId, to, Dates.newId(), index) ?: return null
        plan.saves.forEach { saveEvent(it) }
        plan.remove?.let { deleteEvent(it.id) }
        return TodoMoved(itemId, src.startDate, to, src.checklist.indexOfFirst { it.id == itemId })
    }

    fun toggleCheck(eventId: String, itemId: String) {
        val e = _data.value?.events?.get(eventId) ?: return
        saveEvent(e.copy(checklist = e.checklist.map { if (it.id == itemId) it.copy(done = !it.done, doneBy = if (!it.done) myId else null) else it }))
    }

    /** 정해진 값으로 체크(홈 화면 위젯). 이미 그 값이면 아무것도 하지 않는다 */
    fun setCheck(eventId: String, itemId: String, done: Boolean) {
        val e = _data.value?.events?.get(eventId) ?: return
        if (e.checklist.any { it.id == itemId && it.done != done }) toggleCheck(eventId, itemId)
    }

    /** 앱이 막 켜졌으면 폰의 사본을 다 읽을 때까지 기다린다(위젯에서 누른 것이 사라지지 않게) */
    suspend fun awaitReady() {
        _auth.first { it != AuthState.Loading }
    }

    /** 보내던 것·받던 것·폰에 적던 것이 끝날 때까지 기다린다(위젯은 이게 끝나면 앱이 꺼질 수 있다). 인터넷이 없어 못 보낸 것은 폰에 남아 다음에 간다 */
    suspend fun settle() {
        do delay(100) while (box.busy || pullLock.isLocked || saveJob?.isActive == true)
    }

    // ---- 사진 일기 ----

    /** 사진 한 장(큰 것·작은 것)을 나란히 올린다. 끊기면 그 한 벌만 다시. 돌려주는 것은 파일 id (f, t). */
    suspend fun uploadPhoto(full: ByteArray, thumb: ByteArray): Pair<String, String> {
        val moved = java.util.Collections.synchronizedList(mutableListOf<String>())
        val ids = try {
            coroutineScope {
                val f = async { sendNear(full, moved) }
                val t = async { sendNear(thumb, moved) }
                f.await() to t.await()
            }
        } catch (e: ApiError) {
            if (e.code != "bad_request") throw e
            // 서버에 새 길이 아직 없다: 예전 길로
            val p = withContext(Dispatchers.Default) {
                buildJsonObject { put("full", Photos.b64(full)); put("thumb", Photos.b64(thumb)); put("date", Dates.today()) }
            }
            val d = rpc("uploadPhoto", p).jsonObject
            d["f"]!!.jsonPrimitive.content to d["t"]!!.jsonPrimitive.content
        }
        // 저장소로 옮기는 것은 기다리지 않는다. 못 전해도 서버가 매일, 또 누가 볼 때 옮긴다
        if (moved.isNotEmpty()) scope.launch { runCatching { withSession { Api.seoulDone(moved.toList(), it) } } }
        withContext(Dispatchers.IO) {
            Photos.remember(ids.first, full)
            Photos.remember(ids.second, thumb)
        }
        return ids
    }

    private val tickets = Tickets { n -> Api.seoulTickets(n, session?.token ?: throw ApiError("not_authenticated")) }

    /** 곧 사진을 고를 것 같을 때: 서울 올리기 주소를 미리 받아 둔다 */
    fun warmUploads() {
        if (session != null) scope.launch { tickets.fill() }
    }

    /** 사진 한 벌: 가까운 서울로, 안 되면 지금 길로. moved 에 서울로 간 id 를 적는다 */
    private suspend fun sendNear(jpeg: ByteArray, moved: MutableList<String>): String {
        tickets.take()?.let { t ->
            warmUploads()
            try {
                Api.seoulPut(t.url, jpeg)
                moved += t.id
                return t.id
            } catch (e: ApiError) {
                tickets.failed()
            }
        }
        return sendPhoto(jpeg)
    }

    private suspend fun sendPhoto(jpeg: ByteArray): String = withSession { Api.photo(jpeg, it) }

    /** 일정 대화의 PDF 를 올리고 파일 id 를 받는다 */
    suspend fun uploadPdf(bytes: ByteArray): String = withSession { Api.pdf(bytes, it) }

    suspend fun fetchPdf(id: String, into: java.io.File) = withSession { Api.fetchPdf(id, it, into) }

    /**
     * 일정 대화의 동영상을 조각내어 세 개씩 나란히 올린다. 끊기면 그 조각만 다시 보낸다.
     * onProgress = 0..1(다른 스레드에서 부른다). 길이(ms)는 부른 쪽이 채운다.
     */
    suspend fun uploadVideo(src: File, onProgress: (Float) -> Unit): ChatVideo {
        val size = src.length()
        val (id, upload) = withSession { Api.videoOpen(size, it) }
        try {
            val sent = AtomicLongArray(VideoFile.parts(size))
            val lanes = Semaphore(3)
            val etags = coroutineScope {
                (1..VideoFile.parts(size)).map { n ->
                    async {
                        lanes.withPermit {
                            val (from, to) = VideoFile.part(size, n)
                            val bytes = withContext(Dispatchers.IO) {
                                RandomAccessFile(src, "r").use { f -> ByteArray((to - from).toInt()).also { f.seek(from); f.readFully(it) } }
                            }
                            withSession { token ->
                                Api.videoPart(id, upload, n, bytes, token) { done ->
                                    sent.set(n - 1, done)
                                    onProgress((0 until sent.length()).sumOf { sent.get(it) }.toFloat() / size)
                                }
                            }
                        }
                    }
                }.awaitAll()
            }
            return ChatVideo(id, withSession { Api.videoDone(id, upload, etags, it) }, size)
        } catch (e: Exception) {
            // 올리다 만 조각을 치운다. 못 치워도 알리지 않는다
            scope.launch { runCatching { session?.let { Api.videoDrop(id, upload, it.token) } } }
            throw e
        }
    }

    suspend fun fetchVideo(id: String, into: File) = withSession { Api.fetchVideo(id, it, into) }

    /** 파일을 바로 주고받는 요청: 끊기면 다시 하고, 로그인이 풀렸으면 나간다 */
    private suspend fun <T> withSession(run: suspend (token: String) -> T): T {
        val s = session ?: throw ApiError("not_authenticated")
        try {
            return Uploads.withRetry({ (it as? ApiError)?.code }) { run(s.token) }
        } catch (e: ApiError) {
            if (e.code == "not_authenticated") withContext(Dispatchers.Main) { dropSession() }
            throw e
        }
    }

    /** 올려 두고 안 쓰게 된 사진을 치운다. 못 치워도 알리지 않는다. */
    suspend fun dropPhotos(ids: List<String>) {
        runCatching { rpc("dropPhotos", buildJsonObject { put("ids", JsonArray(ids.map { kotlinx.serialization.json.JsonPrimitive(it) })) }) }
    }

    /** 사진 하나를 파일로 받는다. 서버에 이 길이 없으면(bad_request) fetchPhotos 로 */
    suspend fun fetchPhoto(id: String, into: File) = withSession { Api.fetchPhoto(id, it, into) }

    suspend fun fetchPhotos(ids: List<String>): Map<String, String> {
        val d = rpc("photos", buildJsonObject { put("ids", JsonArray(ids.map { kotlinx.serialization.json.JsonPrimitive(it) })) })
        return (d as? JsonObject)?.mapValues { it.value.jsonPrimitive.content }.orEmpty()
    }

    fun saveDiary(post: DiaryPost) {
        val prev = _data.value?.diary?.get(post.id)
        val now = Dates.nowIso()
        val local = post.copy(
            likes = prev?.likes ?: emptyList(), comments = prev?.comments ?: emptyList(),
            createdBy = prev?.createdBy ?: myId, createdAt = prev?.createdAt?.ifBlank { null } ?: now, updatedAt = now,
        )
        edit { it.copy(diary = it.diary + (local.id to local)) }
        send(listOf("diary:${post.id}"), "saveDiary", buildJsonObject { put("post", enc(DiaryPost.serializer(), local)) })
    }

    fun deleteDiary(id: String) {
        edit { it.copy(diary = it.diary - id) }
        send(listOf("diary:$id"), "deleteDiary", buildJsonObject { put("id", id) })
    }

    fun likeDiary(id: String) {
        val uid = myId ?: return
        val on = uid !in (_data.value?.diary?.get(id)?.likes ?: return)
        edit { s -> s.diary[id]?.let { d -> s.copy(diary = s.diary + (id to d.copy(likes = if (on) d.likes + uid else d.likes - uid))) } ?: s }
        send(listOf("diary:$id"), "likeDiary", buildJsonObject { put("id", id); put("on", on) })
    }

    fun commentDiary(id: String, body: String) {
        val cid = Dates.newId()
        edit { s -> s.diary[id]?.let { d -> s.copy(diary = s.diary + (id to d.copy(comments = d.comments + DiaryComment(cid, myId, body, Dates.nowIso())))) } ?: s }
        send(listOf("diary:$id"), "commentDiary", buildJsonObject { put("id", id); put("commentId", cid); put("body", body) })
    }

    fun deleteDiaryComment(id: String, commentId: String) {
        edit { s -> s.diary[id]?.let { d -> s.copy(diary = s.diary + (id to d.copy(comments = d.comments.filterNot { it.id == commentId }))) } ?: s }
        send(listOf("diary:$id"), "deleteDiaryComment", buildJsonObject { put("id", id); put("commentId", commentId) })
    }

    // ---- 알림 ----

    suspend fun savePushToken(fcmToken: String) {
        if (_auth.value != AuthState.Ready) return
        runCatching { rpc("savePush", buildJsonObject { putJsonObject("subscription") { put("fcmToken", fcmToken) } }) }
    }

    fun emitError(msg: String) {
        _errors.tryEmit(msg)
    }
}

@Suppress("unused")
private val stringList = ListSerializer(String.serializer())

@Suppress("unused")
private fun photoKeys(p: List<DiaryPhoto>) = p.flatMap { listOf(it.f, it.t) }
