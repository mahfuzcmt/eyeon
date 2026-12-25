package com.webinnovation.eyeon.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LoginIdTest {

    @Test
    void one_number_however_it_is_written() {
        assertEquals("1712345678", LoginId.phoneKey("01712345678"));
        assertEquals("1712345678", LoginId.phoneKey("+880 1712-345678"));
        assertEquals("1712345678", LoginId.phoneKey("8801712345678"));
        assertEquals("1712345678", LoginId.phoneKey(" 01712 345 678 "));
    }

    @Test
    void too_short_or_too_long_is_not_a_number() {
        assertNull(LoginId.phoneKey("12345"));
        assertNull(LoginId.phoneKey("rafi"));
        assertNull(LoginId.phoneKey("1234567890123456"));
        assertNull(LoginId.phoneKey(null));
    }

    @Test
    void a_number_to_save_on_an_account_is_digits_with_the_usual_punctuation() {
        assertTrue(LoginId.validPhone("01712345678"));
        assertTrue(LoginId.validPhone("+880 1712-345678"));
        assertFalse(LoginId.validPhone("0171234"));
        assertFalse(LoginId.validPhone("call 01712345678"));
        assertFalse(LoginId.validPhone("parent@x.test"));
        assertFalse(LoginId.validPhone(null));
    }

    @Test
    void an_at_sign_makes_it_an_email() {
        assertFalse(LoginId.isPhone("parent@x.test"));
        assertTrue(LoginId.isPhone("01712345678"));
        assertEquals("parent@x.test", LoginId.throttleKey(" parent@x.test "));
        assertEquals("tel:1712345678", LoginId.throttleKey("+8801712345678"));
        assertEquals("tel:1712345678", LoginId.throttleKey("01712-345678"));
    }
}
