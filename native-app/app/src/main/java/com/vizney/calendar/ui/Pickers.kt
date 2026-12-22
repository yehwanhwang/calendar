package com.vizney.calendar.ui

import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TimePickerDefaults
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import com.vizney.calendar.ui.theme.LocalPalette
import com.vizney.calendar.ui.theme.T
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset

/*
 * 날짜·시각 고르기 창. 뒤 화면과 헷갈려 '확인' 대신 뒤의 '저장'을 누르던 문제(2026-12-22) 때문에
 * 어두운 화면에서는 창 바탕을 한 단계 밝게(p.raised), 뒤는 더 어둡게 하고 '확인'은 채운 버튼으로 둔다.
 * 창 밖을 눌러도 닫히지 않는다(고른 값이 말없이 사라지지 않게). 닫기는 취소·뒤로.
 */

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DayPickerDialog(date: String, onDismiss: () -> Unit, onPick: (String) -> Unit) {
    val p = LocalPalette.current
    val state = rememberDatePickerState(initialSelectedDateMillis = LocalDate.parse(date).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
    val colors = DatePickerDefaults.colors(
        containerColor = p.raised, selectedDayContainerColor = p.ink, selectedDayContentColor = p.onInk,
        todayDateBorderColor = p.ink, todayContentColor = p.ink, selectedYearContainerColor = p.ink, selectedYearContentColor = p.onInk,
        dividerColor = p.ink.copy(alpha = 0.12f),
    )
    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            PickerConfirm(Modifier.padding(end = 8.dp)) {
                state.selectedDateMillis?.let { onPick(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()) }
                onDismiss()
            }
        },
        dismissButton = { PickerCancel(onDismiss) },
        colors = colors,
        properties = DialogProperties(dismissOnClickOutside = false, usePlatformDefaultWidth = false),
    ) {
        DimBehind()
        DatePicker(state, colors = colors)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClockPickerDialog(time: String, onDismiss: () -> Unit, onPick: (String) -> Unit) {
    val p = LocalPalette.current
    val cur = LocalTime.parse(time)
    val state = rememberTimePickerState(cur.hour, cur.minute, is24Hour = false)
    val field = p.ink.copy(alpha = 0.08f)
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = p.raised,
        confirmButton = {
            PickerConfirm {
                onPick("%02d:%02d".format(state.hour, state.minute))
                onDismiss()
            }
        },
        dismissButton = { PickerCancel(onDismiss) },
        properties = DialogProperties(dismissOnClickOutside = false),
        text = {
            DimBehind()
            TimePicker(
                state,
                colors = TimePickerDefaults.colors(
                    clockDialColor = field, selectorColor = p.ink, containerColor = p.raised,
                    periodSelectorBorderColor = p.muted,
                    periodSelectorSelectedContainerColor = p.ink, periodSelectorSelectedContentColor = p.onInk,
                    timeSelectorSelectedContainerColor = p.ink, timeSelectorSelectedContentColor = p.onInk,
                    timeSelectorUnselectedContainerColor = field, timeSelectorUnselectedContentColor = p.ink,
                ),
            )
        },
    )
}

@Composable
private fun PickerConfirm(modifier: Modifier = Modifier, onClick: () -> Unit) {
    val p = LocalPalette.current
    Button(onClick, modifier, colors = ButtonDefaults.buttonColors(containerColor = p.ink, contentColor = p.onInk)) {
        Text("확인", style = T.label, color = p.onInk)
    }
}

@Composable
private fun PickerCancel(onClick: () -> Unit) {
    TextButton(onClick) { Text("취소", style = T.label, color = LocalPalette.current.muted) }
}

/** 어두운 화면: 뒤의 흰 '저장' 버튼이 기본 어둡기(0.6)로는 아직 눌러도 될 것처럼 밝아 더 어둡게 */
@Composable
private fun DimBehind() {
    if (!LocalPalette.current.dark) return
    val window = (LocalView.current.parent as? DialogWindowProvider)?.window
    SideEffect { window?.setDimAmount(0.8f) }
}
