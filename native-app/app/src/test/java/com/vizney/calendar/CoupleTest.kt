package com.vizney.calendar

import com.vizney.calendar.data.Snapshot
import com.vizney.calendar.domain.Member
import org.junit.Assert.assertEquals
import org.junit.Test

/** 커플 누구나 맞는 표시: 역할 값(a/b, 예전 husband/wife)은 화면에 나오지 않고 이름으로 보인다 */
class CoupleTest {
    private fun snap(vararg m: Member) = Snapshot(userId = "me", members = m.associateBy { it.userId })

    @Test fun ownerLabelUsesNames() {
        val s = snap(Member("me", "a", "지우"), Member("you", "b", "하늘"))
        assertEquals("함께", s.ownerLabel("both"))
        assertEquals("지우", s.ownerLabel("a"))
        assertEquals("하늘", s.ownerLabel("b"))
        assertEquals("b", s.partnerRole)
    }

    @Test fun oldRolesStillWork() {
        val s = snap(Member("me", "wife", "지우"), Member("you", "husband", "하늘"))
        assertEquals("지우", s.ownerLabel("wife"))
        assertEquals("하늘", s.ownerLabel("husband"))
    }

    @Test fun beforePartnerJoins() {
        val s = snap(Member("me", "a", "지우"))
        assertEquals("상대방", s.partnerName)
        assertEquals("b", s.partnerRole)
        assertEquals("상대방", s.ownerLabel("b"))
        assertEquals("상대", s.nameOf("someone"))
        assertEquals("지우", s.nameOf("me"))
    }

    @Test fun blankNameFallsBack() {
        val s = snap(Member("me", "a", ""), Member("you", "b", " "))
        assertEquals("나", s.nameOf("me"))
        assertEquals("나", s.ownerLabel("a"))
        assertEquals("상대방", s.partnerName)
    }

    @Test fun partnerIsCalledByNameOrJjak() {
        assertEquals("하늘님", snap(Member("me", "a", "지우"), Member("you", "b", " 하늘 ")).partnerCall)
        assertEquals("상대방", snap(Member("me", "a", "지우")).partnerCall)
        assertEquals("상대방", Brand.partnerCall("  "))
    }

    @Test fun inviteMessageCarriesLinkAndCode() {
        assertEquals("https://calendar.vizney.com/invite/?invite=K7P2QX", Brand.inviteLink("K7P2QX"))
        val msg = Brand.inviteMessage("K7P2QX", "지우")
        assertEquals(true, msg.startsWith("지우님이 "))
        assertEquals(true, msg.contains("https://calendar.vizney.com/invite/?invite=K7P2QX"))
        assertEquals(true, msg.endsWith("초대 코드: K7P2QX"))
        assertEquals(true, Brand.inviteMessage("K7P2QX", " ").startsWith("함께 쓰자고 "))
    }

    @Test fun inviteInputIsCleaned() {
        assertEquals("K7P2QX", Brand.normalizeInvite(" k7p-2qx "))
        // 헷갈리는 0·O·1·I 는 코드에 없다
        assertEquals("ABC", Brand.normalizeInvite("a0b1cIO"))
        assertEquals(6, Brand.normalizeInvite("ABCDEFGHJK").length)
    }
}
