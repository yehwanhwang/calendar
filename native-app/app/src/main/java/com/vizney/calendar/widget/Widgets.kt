package com.vizney.calendar.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.RelativeSizeSpan
import android.text.style.StrikethroughSpan
import android.view.View
import android.widget.RemoteViews
import androidx.annotation.RequiresApi
import androidx.compose.ui.graphics.toArgb
import com.vizney.calendar.MainActivity
import com.vizney.calendar.R
import com.vizney.calendar.data.AuthState
import com.vizney.calendar.data.Repo
import com.vizney.calendar.data.Snapshot
import com.vizney.calendar.domain.Anniversary
import com.vizney.calendar.domain.Bar
import com.vizney.calendar.domain.Dates
import com.vizney.calendar.ui.theme.categoryColor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.time.YearMonth
import java.util.concurrent.ConcurrentHashMap

/**
 * 홈 화면 위젯 셋: 달력, 할 일(2026-12-30 사용자 "위젯을 만들어보자. 달력이랑 투두리스트 있으면 좋겠어"), 디데이(2026-12-31 "디데이 위젯 추가").
 * 폰의 사본(Repo.data)을 그대로 그린다. 앱에서 바뀌면 바로, 상대가 바꾼 것은 30분에 한 번(updatePeriodMillis) 받아 와서 다시 그린다.
 * 위젯은 홈 화면 앱이 그리므로 글꼴은 폰 글꼴이고, 색은 values·values-night 의 widget_* 를 따라 다크 모드가 저절로 된다.
 */
object Widgets {
    private const val PREFS = "widgets"
    private val drawing = Mutex()

    /** 앱이 살아 있는 동안 데이터가 바뀔 때마다 다시 그린다 */
    fun init(context: Context) {
        Repo.scope.launch {
            combine(Repo.data, Repo.auth) { _, _ -> }.collectLatest {
                delay(300)
                refresh(context)
            }
        }
    }

    private fun ids(context: Context, cls: Class<*>): IntArray =
        AppWidgetManager.getInstance(context)?.getAppWidgetIds(ComponentName(context, cls)) ?: IntArray(0)

    /** 위젯마다 마지막으로 그린 내용. 달라진 것이 없으면 홈 화면에 다시 보내지 않는다(보낼 때마다 홈 화면이 통째로 다시 그려 버벅인다) */
    private val drawn = ConcurrentHashMap<Int, Any>()

    private fun AppWidgetManager.draw(id: Int, key: Any, force: Boolean, views: () -> RemoteViews) {
        if (!force && drawn[id] == key) return
        runCatching { updateAppWidget(id, views()) }.onSuccess { drawn[id] = key }.onFailure { drawn.remove(id) }
    }

    /** force = 같은 내용이어도 보낸다. todosOnly = 할 일 위젯만 */
    suspend fun refresh(context: Context, force: Boolean = false, todosOnly: Boolean = false) = withContext(Dispatchers.Default) {
        val monthIds = if (todosOnly) IntArray(0) else ids(context, MonthWidget::class.java)
        val ddays = if (todosOnly) IntArray(0) else ids(context, DdayWidget::class.java)
        val todos = ids(context, TodoWidget::class.java)
        if (monthIds.isEmpty() && todos.isEmpty() && ddays.isEmpty()) return@withContext
        // 나란히 그리다가 옛 내용이 나중에 덮이지 않게 한 번에 하나씩, 그릴 때의 최신 값으로
        drawing.withLock {
            val auth = Repo.auth.value
            if (auth == AuthState.Loading) return@withLock
            val s = Repo.data.value.takeIf { auth == AuthState.Ready }
            val m = AppWidgetManager.getInstance(context)
            val today = Dates.today()
            // 가벼운 할 일부터. 달력은 칸이 많아 그리는 데 오래 걸린다
            if (todos.isNotEmpty()) {
                val rows = s?.let { WidgetData.todos(it, today, justDone) }
                val old = s?.let { WidgetData.oldTodos(it, today).size } ?: 0
                for (id in todos) m.draw(id, listOf(rows, old, today), force) { todo(context, rows, today, old) }
            }
            if (ddays.isNotEmpty()) {
                val list = s?.let { WidgetData.ddays(it, today) }
                val key = list?.map { listOf(it.key, it.label, it.dday, it.star) }
                for (id in ddays) {
                    val w = width(context, m, id)
                    val h = height(context, m, id)
                    m.draw(id, listOf(key, today, w, h), force) { dday(context, list, w, h) }
                }
            }
            for (id in monthIds) {
                val shown = shownMonth(context, id, today)
                val grid = s?.let { WidgetData.month(it, shown, today, height(context, m, id)) }
                val key = listOf(grid?.key(), shown, today, s?.categories?.mapValues { it.value.color }, isDark(context))
                m.draw(id, key, force) { month(context, s, grid, shown, today, id) }
            }
        }
        redrawAtMidnight(context)
    }

    /** 세로 화면에서의 위젯 높이(dp) */
    private fun height(context: Context, m: AppWidgetManager, id: Int): Int {
        val o = m.getAppWidgetOptions(id)
        val land = context.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        val h = o.getInt(if (land) AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
        return if (h > 0) h else 380
    }

    /** 세로 화면에서의 위젯 너비(dp) */
    private fun width(context: Context, m: AppWidgetManager, id: Int): Int {
        val o = m.getAppWidgetOptions(id)
        val land = context.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        val w = o.getInt(if (land) AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
        return if (w > 0) w else 160
    }

    // ---- 넘겨 보는 달 ----

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun shownMonth(context: Context, id: Int, today: String) = WidgetData.readMonth(prefs(context).getString("m$id", null), today)

    /** by = 0 이면 이번 달로 */
    fun turn(context: Context, id: Int, by: Int) {
        val today = Dates.today()
        val next = if (by == 0) YearMonth.parse(today.take(7)) else shownMonth(context, id, today).plusMonths(by.toLong())
        prefs(context).edit().putString("m$id", WidgetData.saveMonth(next, today)).apply()
    }

    fun forget(context: Context, ids: IntArray) {
        ids.forEach { drawn.remove(it) }
        prefs(context).edit().apply { ids.forEach { remove("m$it") } }.apply()
    }

    // ---- 누르면 할 일 ----

    private const val KEEP = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT

    /** 앱을 그 주소로 연다(ui/Nav.kt 의 openUrl). data 는 PendingIntent 끼리 서로 다르게 하려고만 넣는다 */
    private fun open(context: Context, url: String): PendingIntent = PendingIntent.getActivity(
        context, 0, openIntent(context, url), KEEP,
    )

    private fun act(context: Context, action: String, key: String, fill: Intent.() -> Unit = {}): PendingIntent = PendingIntent.getBroadcast(
        context, 0, Intent(context, WidgetActions::class.java).setAction(action).setData(Uri.fromParts("widget", key, null))
            .addFlags(Intent.FLAG_RECEIVER_FOREGROUND).apply(fill), KEEP,
    )

    /** 자정이 지나면 오늘 표시와 할 일의 날짜(어제·오늘·내일)를 바꾼다. 화면이 꺼져 있으면 켤 때 그린다(폰을 깨우지 않음) */
    private fun redrawAtMidnight(context: Context) {
        val at = Dates.parse(Dates.today()).plusDays(1).atStartOfDay(Dates.zone).toInstant().toEpochMilli() + 1_000
        context.getSystemService(AlarmManager::class.java)?.setAndAllowWhileIdle(AlarmManager.RTC, at, act(context, WidgetActions.REDRAW, "midnight"))
    }

    // ---- 색 ----

    private fun isDark(context: Context) = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

    /** 밝은·어두운 화면 색을 같이 넣는다(안드로이드 12 부터는 다크 모드로 바뀌면 저절로 바뀐다) */
    private fun RemoteViews.tint(context: Context, id: Int, light: Int, dark: Int) {
        if (Build.VERSION.SDK_INT >= 31) setColorInt(id, "setColorFilter", light, dark)
        else setInt(id, "setColorFilter", if (isDark(context)) dark else light)
    }

    private fun RemoteViews.textColor(context: Context, id: Int, res: Int) {
        if (Build.VERSION.SDK_INT >= 31) setColor(id, "setTextColor", res) else setTextColor(id, context.getColor(res))
    }

    private fun mix(color: Int, over: Int, alpha: Float): Int {
        fun ch(shift: Int) = ((color shr shift and 0xFF) * alpha + (over shr shift and 0xFF) * (1 - alpha)).toInt()
        return (0xFF shl 24) or (ch(16) shl 16) or (ch(8) shl 8) or ch(0)
    }

    // ---- 달력 ----

    private fun big(num: String, rest: String, size: Float): CharSequence = SpannableStringBuilder(num + rest).apply {
        setSpan(RelativeSizeSpan(size), num.length, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
    }

    private val AUTH_TEXT = "앱을 열어 로그인하면 여기에 보여요"

    fun month(context: Context, s: Snapshot?, grid: MonthGrid?, month: YearMonth, today: String, id: Int): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.widget_month)
        val year = if (month.year != Dates.parse(today).year) " ${month.year}" else ""
        v.setTextViewText(R.id.title, big("${month.monthValue}", "월$year", 0.58f))
        val home = open(context, "./#/")
        v.setOnClickPendingIntent(R.id.title, home)
        val on = if (s != null && grid != null) View.VISIBLE else View.GONE
        for (x in intArrayOf(R.id.prev, R.id.next, R.id.add, R.id.weekdays, R.id.weeks)) v.setViewVisibility(x, on)
        v.setViewVisibility(R.id.empty, if (s == null || grid == null) View.VISIBLE else View.GONE)
        v.setViewVisibility(R.id.back_today, View.GONE)
        if (s == null || grid == null) {
            v.setTextViewText(R.id.empty, AUTH_TEXT)
            v.setOnClickPendingIntent(R.id.empty, home)
            return v
        }
        val now = month.toString() == today.take(7)
        if (!now) v.setViewVisibility(R.id.back_today, View.VISIBLE)
        fun turn(by: Int) = act(context, WidgetActions.TURN, "$id/$by") { putExtra("id", id); putExtra("by", by) }
        v.setOnClickPendingIntent(R.id.back_today, turn(0))
        v.setOnClickPendingIntent(R.id.prev, turn(-1))
        v.setOnClickPendingIntent(R.id.next, turn(1))
        v.setOnClickPendingIntent(R.id.add, open(context, "./#/new?d=${if (now) today else month.atDay(1)}"))
        v.removeAllViews(R.id.weeks)
        for (w in grid.weeks) v.addView(R.id.weeks, week(context, s, w))
        return v
    }

    private fun week(context: Context, s: Snapshot, w: WeekRow): RemoteViews {
        val row = RemoteViews(context.packageName, R.layout.widget_week)
        for (d in w.days) row.addView(R.id.days, day(context, d))
        for (lane in 0 until w.lanes) {
            val bars = w.layout.bars.filter { it.lane == lane }.sortedBy { it.col }
            val line = RemoteViews(context.packageName, R.layout.widget_lane)
            var c = 0
            for (b in bars) {
                while (c < b.col) { line.addView(R.id.lane, gap(context)); c++ }
                line.addView(R.id.lane, bar(context, s, b))
                c += b.span
            }
            while (c < 7) { line.addView(R.id.lane, gap(context)); c++ }
            row.addView(R.id.lanes, line)
        }
        if (w.lanes > 0 && w.layout.more.any { it > 0 }) {
            val line = RemoteViews(context.packageName, R.layout.widget_lane)
            for (n in w.layout.more) line.addView(R.id.lane, gap(context, if (n > 0) "+$n" else ""))
            row.addView(R.id.lanes, line)
        }
        return row
    }

    private fun gap(context: Context, text: String = "") = RemoteViews(context.packageName, R.layout.widget_gap).apply {
        if (text.isNotEmpty()) setTextViewText(R.id.more, text)
    }

    private fun day(context: Context, d: DayCell): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.widget_day)
        v.setTextViewText(R.id.num, "${d.num}")
        v.textColor(context, R.id.num, when {
            d.today -> R.color.widget_on_ink
            !d.inMonth -> R.color.widget_faint
            d.red -> R.color.widget_red
            else -> R.color.widget_ink
        })
        if (d.today) v.setInt(R.id.num, "setBackgroundResource", R.drawable.widget_today)
        // 점만 찍는 작은 크기에서는 배지가 날짜 숫자를 가려서 뺀다
        if (d.left > 0 && !d.small) {
            v.setViewVisibility(R.id.todos, View.VISIBLE)
            v.setTextViewText(R.id.todos, if (d.left > 9) "9+" else "${d.left}")
        }
        if (d.stickers.isNotEmpty()) {
            v.setViewVisibility(R.id.stickers, View.VISIBLE)
            v.setTextViewText(R.id.stickers, d.stickers.joinToString(""))
        }
        if (d.dots.isNotEmpty()) {
            v.setViewVisibility(R.id.dots, View.VISIBLE)
            v.setTextViewText(R.id.dots, SpannableStringBuilder().apply {
                val dark = isDark(context)
                for (name in d.dots) append("●", ForegroundColorSpan(categoryColor(name, dark).toArgb()), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            })
        }
        v.setContentDescription(R.id.day, Dates.formatDay(d.date) + (if (d.events > 0) ", 일정 ${d.events}개" else "") + (if (d.left > 0) ", 할 일 ${d.left}개" else ""))
        v.setOnClickPendingIntent(R.id.day, open(context, "./#/day?d=${d.date}"))
        return v
    }

    private val BARS = intArrayOf(R.layout.widget_bar_1, R.layout.widget_bar_2, R.layout.widget_bar_3, R.layout.widget_bar_4, R.layout.widget_bar_5, R.layout.widget_bar_6, R.layout.widget_bar_7)

    /** 달력 막대와 같은 모양: 옅은 카테고리 색 바탕 + 왼쪽 진한 선(지난주에서 이어진 것은 선 없이) */
    private fun bar(context: Context, s: Snapshot, b: Bar): RemoteViews {
        val v = RemoteViews(context.packageName, BARS[b.span - 1])
        val name = s.categories[b.occ.event.categoryId]?.color
        val light = categoryColor(name).toArgb()
        val dark = categoryColor(name, true).toArgb()
        v.tint(context, R.id.bar_bg, mix(light, 0xFFFFFF, 0.20f), mix(dark, 0x0B0B0B, 0.34f))
        v.tint(context, R.id.bar_edge, light, dark)
        if (b.contLeft) v.setViewVisibility(R.id.bar_edge, View.GONE)
        v.setTextViewText(R.id.bar_text, b.occ.event.title)
        return v
    }

    // ---- 디데이 ----

    /** 하트를 켠 일정까지 남은 날. 위젯 크기에 따라 하나 크게·한 줄·목록(WidgetData.ddayShape). list = null 이면 로그인 전 */
    fun dday(context: Context, list: List<Anniversary>?, width: Int, height: Int): RemoteViews {
        if (list.isNullOrEmpty()) {
            val v = RemoteViews(context.packageName, R.layout.widget_dday_empty)
            v.setTextViewText(R.id.empty, if (list == null) AUTH_TEXT else "일정 제목 옆 하트를 켜면\n여기에 D-day 가 보여요")
            v.setOnClickPendingIntent(R.id.empty, open(context, "./#/"))
            return v
        }
        val shape = WidgetData.ddayShape(width, height, list.size)
        if (shape != DdayShape.LIST) {
            val v = RemoteViews(context.packageName, when (shape) {
                DdayShape.LINE -> R.layout.widget_dday_line
                DdayShape.SMALL -> R.layout.widget_dday_small
                else -> R.layout.widget_dday_one
            })
            ddayText(context, v, list[0])
            // 제목은 자리가 넉넉할 때만 두 줄
            if (shape == DdayShape.ONE && height >= 160) v.setInt(R.id.text, "setMaxLines", 2)
            return v
        }
        val v = RemoteViews(context.packageName, R.layout.widget_dday_list)
        v.removeAllViews(R.id.rows)
        list.take(WidgetData.ddayRows(height)).forEachIndexed { i, a ->
            v.addView(R.id.rows, RemoteViews(context.packageName, R.layout.widget_dday_row).apply {
                ddayText(context, this, a)
                if (i == 0) setViewVisibility(R.id.line, View.INVISIBLE)
            })
        }
        return v
    }

    /** 누르면 '다가오는 날' 목록의 줄과 같은 곳: 매년 돌아오는 기념일은 제안 화면, 그 밖은 그 일정 */
    private fun ddayText(context: Context, v: RemoteViews, a: Anniversary) {
        // 1년 안의 날이고 D-day 가 옆에 있어 연도는 쓰지 않는다(달력 위 띠와 같게)
        val day = Dates.formatDay(a.date)
        v.setTextViewText(R.id.num, a.ddayLabel)
        v.setTextViewText(R.id.text, a.label)
        v.setTextViewText(R.id.date, day)
        v.setContentDescription(R.id.open, "${a.label}, ${a.ddayLabel}, $day")
        v.setOnClickPendingIntent(R.id.open, open(context, if (a.star) "./#/event/${a.event.id}?d=${a.date}" else "./#/anniversary?e=${a.event.id}&d=${a.date}"))
    }

    // ---- 할 일 ----

    /** 방금 체크한 할 일. 잘못 눌렀으면 다시 눌러 되돌릴 수 있게 잠깐 그 자리에 남긴다(WidgetActions) */
    val justDone: MutableSet<String> = ConcurrentHashMap.newKeySet()

    /** 위젯에서 체크를 누른 횟수(화면 스레드에서만 바꾼다). 잇달아 누르고 있는지 본다 */
    var taps = 0

    /** list = null 이면 로그인 전. old = 어제보다 오래된 할 일 수(맨 아래 한 줄로 접는다) */
    fun todo(context: Context, list: List<TodoRow>?, today: String, old: Int = 0): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.widget_todo)
        val rows = list.orEmpty()
        v.setOnClickPendingIntent(R.id.title, open(context, if (list == null) "./#/" else "./#/day?d=$today"))
        val add = open(context, "./#/todo")
        v.setOnClickPendingIntent(R.id.add, add)
        v.setViewVisibility(R.id.add, if (list == null) View.GONE else View.VISIBLE)
        v.setViewVisibility(R.id.empty, if (rows.isEmpty()) View.VISIBLE else View.GONE)
        v.setTextViewText(R.id.empty, if (list == null) AUTH_TEXT else "남은 할 일이 없어요")
        v.setOnClickPendingIntent(R.id.empty, if (list == null) open(context, "./#/") else add)
        v.setViewVisibility(R.id.old, if (old > 0) View.VISIBLE else View.GONE)
        if (old > 0) {
            v.setTextViewText(R.id.old_text, "지난 할 일 ${old}개")
            v.setOnClickPendingIntent(R.id.old, open(context, "./#/late"))
        }
        // 안드로이드 12 부터는 넘겨 보는 목록, 그 전에는 들어가는 만큼만
        val scroll = Build.VERSION.SDK_INT >= 31
        v.setViewVisibility(R.id.list, if (rows.isNotEmpty() && scroll) View.VISIBLE else View.GONE)
        v.setViewVisibility(R.id.rows, if (rows.isNotEmpty() && !scroll) View.VISIBLE else View.GONE)
        if (scroll) {
            val items = RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(2)
            WidgetData.groups(rows.take(100), today).forEach { g ->
                val first = g.rows.first()
                items.addItem("head ${first.date} ${first.eventId}".hashCode().toLong(), head(context, g).apply {
                    setOnClickFillInIntent(R.id.open, Intent().putExtra("url", url(first)))
                })
                g.rows.forEach { r ->
                    items.addItem(r.itemId.hashCode().toLong(), row31(context, r).apply {
                        setOnClickFillInIntent(R.id.open, Intent().putExtra("url", url(r)))
                    })
                }
            }
            v.setRemoteAdapter(R.id.list, items.build())
            // 목록의 줄은 PendingIntent 하나를 같이 쓴다. 체크와 열기를 둘 다 하려고 보이지 않는 화면(WidgetTap)을 거친다.
            // 줄마다 다른 값을 끼워 넣어야 해서 여기만 바꿀 수 있는 PendingIntent 를 쓴다(받는 곳은 우리 앱으로 정해져 있다)
            v.setPendingIntentTemplate(R.id.list, PendingIntent.getActivity(
                context, 0,
                Intent(context, WidgetTap::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_MULTIPLE_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION),
                PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            ))
        } else {
            v.removeAllViews(R.id.rows)
            WidgetData.groups(rows.take(12), today).forEach { g ->
                v.addView(R.id.rows, head(context, g).apply { setOnClickPendingIntent(R.id.open, open(context, url(g.rows.first()))) })
                g.rows.forEach { r ->
                    v.addView(R.id.rows, row(context, r).apply {
                        setOnClickPendingIntent(R.id.check, act(context, WidgetActions.CHECK, r.itemId) { putExtras(check(r)) })
                        setOnClickPendingIntent(R.id.open, open(context, url(r)))
                    })
                }
            }
        }
        return v
    }

    /** 누르면 이 값이 된다. 뒤집기가 아니라 정해진 값이라 빠르게 두 번 눌러도 엇갈리지 않는다 */
    private fun check(r: TodoRow) = Intent().putExtra("event", r.eventId).putExtra("item", r.itemId).putExtra("done", !r.done)

    /** 글자를 누르면: 할 일은 그날(거기서 고치고 미룬다), 준비물은 그 일정 */
    private fun url(r: TodoRow) = if (r.from == null) "./#/day?d=${r.date}" else "./#/event/${r.eventId}?d=${r.date}"

    fun openIntent(context: Context, url: String): Intent =
        Intent(context, MainActivity::class.java).setData(Uri.fromParts("widget", url, null)).putExtra("url", url)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)

    /** 묶음 머리. 목록은 넘길 때 줄을 돌려쓰므로 색을 늘 정한다(안 그러면 '어제'의 빨강이 다른 머리에 남는다) */
    private fun head(context: Context, g: TodoGroup): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.widget_todo_head)
        v.setTextViewText(R.id.open, g.head)
        v.textColor(context, R.id.open, if (g.late) R.color.widget_red else R.color.widget_muted)
        return v
    }

    private fun strike(text: String) = SpannableStringBuilder(text).apply { setSpan(StrikethroughSpan(), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }

    /**
     * 안드로이드 12 부터의 줄(layout-v31): 동그라미가 진짜 체크 칸이라 누르는 순간 홈 화면이 바로 체크해 보인다(우리 앱이 켜지기를 기다리지 않는다).
     * 목록은 넘길 때 줄을 돌려쓰므로 색을 늘 정한다
     */
    @RequiresApi(31)
    private fun row31(context: Context, r: TodoRow): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.widget_todo_row)
        v.setCompoundButtonChecked(R.id.check, r.done)
        v.setOnCheckedChangeResponse(R.id.check, RemoteViews.RemoteResponse.fromFillInIntent(check(r)))
        v.setContentDescription(R.id.check, r.text)
        v.setTextViewText(R.id.open, if (r.done) strike(r.text) else r.text)
        v.textColor(context, R.id.open, if (r.done) R.color.widget_muted else R.color.widget_ink)
        return v
    }

    private fun row(context: Context, r: TodoRow): RemoteViews {
        val v = RemoteViews(context.packageName, if (r.done) R.layout.widget_todo_row_done else R.layout.widget_todo_row)
        v.setTextViewText(R.id.open, if (r.done) strike(r.text) else r.text)
        v.setContentDescription(R.id.check, r.text + if (r.done) ", 완료함" else ", 누르면 완료")
        return v
    }
}
