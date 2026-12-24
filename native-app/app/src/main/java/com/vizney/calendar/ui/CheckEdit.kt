package com.vizney.calendar.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.vizney.calendar.domain.ChecklistItem
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T

/** 적는 칸 옆 단추: 눌러도 포커스(키보드)를 가져가지 않게 */
val KeepTyping = Modifier.focusProperties { canFocus = false }

/**
 * 준비물 한 줄의 글자(일정 방): 누르면 그 자리에서 고치고, 완료를 누르거나 칸을 벗어나면 저장한다.
 * 비우거나 X 를 누르면 [onSave] 에 빈 글을 넘겨 뺀다.
 */
@Composable
fun RowScope.CheckText(item: ChecklistItem, onSave: (String) -> Unit) {
    val p = LocalPalette.current
    val focus = LocalFocusManager.current
    var text by remember(item.id, item.text) { mutableStateOf(item.text) }
    var focused by remember(item.id) { mutableStateOf(false) }
    val commit by rememberUpdatedState { if (text.trim() != item.text) onSave(text) }
    // 고치다가 접거나 뒤로 가도 잃지 않게
    DisposableEffect(item.id) { onDispose { if (focused) commit() } }
    BasicTextField(
        text, { text = it.replace("\n", "").take(200) },
        textStyle = T.body.copy(color = if (item.done) p.muted else p.ink, textDecoration = if (item.done) TextDecoration.LineThrough else null),
        cursorBrush = SolidColor(p.ink),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { focus.clearFocus() }),
        modifier = Modifier.weight(1f).padding(vertical = 8.dp).onFocusChanged { f ->
            if (focused && !f.isFocused) commit()
            focused = f.isFocused
        },
    )
    if (focused) Box(KeepTyping) { IconBtn(Ic.close, "빼기", tint = p.muted, size = 18.dp) { onSave("") } }
}

/**
 * 준비물 추가 칸(일정 방): 키보드 완료나 '추가'를 누르면 바로 저장하고, 칸을 비운 채 키보드를 그대로 둬 연달아 적는다.
 * 빈 칸에서 완료를 누르면 키보드를 닫는다. 적다가 접거나 뒤로 가도 적은 것은 저장한다.
 */
@Composable
fun CheckAdd(label: String, focusNow: Boolean, onFocus: (Boolean) -> Unit, onAdd: (String) -> Unit) {
    val p = LocalPalette.current
    val focus = LocalFocusManager.current
    val requester = remember { FocusRequester() }
    var text by remember { mutableStateOf("") }
    var focused by remember { mutableStateOf(false) }
    val add by rememberUpdatedState {
        val t = text.trim()
        text = ""
        if (t.isNotEmpty()) onAdd(t)
    }
    val tellFocus by rememberUpdatedState(onFocus)
    LaunchedEffect(focusNow) { if (focusNow) runCatching { requester.requestFocus() } }
    DisposableEffect(Unit) { onDispose { add(); tellFocus(false) } }
    Row(Modifier.fillMaxWidth().heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Icon(Ic.plus, null, tint = p.muted, modifier = Modifier.size(18.dp))
        BasicTextField(
            text, { text = it.take(200) },
            singleLine = true,
            textStyle = T.body.copy(color = p.ink),
            cursorBrush = SolidColor(p.ink),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { if (text.isBlank()) focus.clearFocus() else add() }),
            modifier = Modifier.weight(1f).padding(vertical = 12.dp).focusRequester(requester).onFocusChanged { f ->
                if (focused && !f.isFocused) add()
                if (focused != f.isFocused) tellFocus(f.isFocused)
                focused = f.isFocused
            },
            decorationBox = { inner -> Box { if (text.isEmpty()) Text(label, style = T.body, color = p.muted); inner() } },
        )
        if (text.isNotBlank()) Box(KeepTyping) { Pill("추가", filled = true) { add() } }
    }
}
