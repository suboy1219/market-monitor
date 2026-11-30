package com.marketmonitor

import org.junit.Assert.*
import org.junit.Test

class PriceRuleTest {
    private val now = 2_000_000L
    @Test fun strictComparisonsAndBothDirections() {
        assertFalse(PriceRule.check(10.0, now, now, 10.0, true, false, 0).triggered)
        assertFalse(PriceRule.check(10.0, now, now, 10.0, false, false, 0).triggered)
        assertTrue(PriceRule.check(10.1, now, now, 10.0, true, false, 0).triggered)
        assertTrue(PriceRule.check(9.9, now, now, 10.0, false, false, 0).triggered)
    }
    @Test fun noSpamUntilConditionRearms() {
        val first = PriceRule.check(11.0, now, now, 10.0, true, false, 0)
        assertTrue(first.triggered)
        val repeat = PriceRule.check(12.0, now + 1, now + 1, 10.0, true, first.matched, first.evaluatedTs)
        assertFalse(repeat.triggered)
        val reset = PriceRule.check(9.0, now + 2, now + 2, 10.0, true, repeat.matched, repeat.evaluatedTs)
        assertFalse(reset.matched)
        assertTrue(PriceRule.check(11.0, now + 3, now + 3, 10.0, true, reset.matched, reset.evaluatedTs).triggered)
    }
    @Test fun staleFutureInvalidAndOutOfOrderQuotesCannotTriggerOrRearm() {
        for ((price, ts) in listOf(9.0 to now - 900_001, 9.0 to now + 60_001, Double.NaN to now, 9.0 to now - 1)) {
            val decision = PriceRule.check(price, ts, now, 10.0, true, true, now - 1)
            assertFalse(decision.triggered); assertTrue(decision.matched); assertEquals(now - 1, decision.evaluatedTs)
        }
    }
    @Test fun dailySourcesUseTheirOwnFreshnessWindow() {
        assertTrue(PriceRule.check(9.0, now - 1_800_000, now, 10.0, false, false, 0, 36 * 3_600_000L).triggered)
        assertFalse(PriceRule.check(9.0, 1, 200_000_000, 10.0, false, false, 0, 36 * 3_600_000L).triggered)
    }
}
