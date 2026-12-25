package com.webinnovation.eyeon.service;

/**
 * What a user types to say who they are: their email, or the mobile number on their account
 * (2026-12-26, owner: parents know their number, not an email). Pure.
 *
 * <p>Numbers are compared by their last {@link #KEY_DIGITS} digits, so "01712-345678",
 * "8801712345678" and "+880 1712 345678" are one number however it was stored.
 */
public final class LoginId {

    static final int KEY_DIGITS = 10;

    private LoginId() {}

    /** Anything without an "@" is taken as a mobile number. */
    public static boolean isPhone(String identifier) {
        return identifier != null && !identifier.contains("@");
    }

    /** The digits a number is matched by, or null when it cannot be a mobile number (under 10 or over 15 digits). */
    public static String phoneKey(String phone) {
        if (phone == null) return null;
        String digits = phone.replaceAll("\\D", "");
        if (digits.length() < KEY_DIGITS || digits.length() > 15) return null;
        return digits.substring(digits.length() - KEY_DIGITS);
    }

    /** A mobile number as a person writes it: digits with an optional +, spaces, dashes or brackets. */
    public static boolean validPhone(String phone) {
        return phone != null && phone.trim().matches("\\+?[0-9 ()-]{10,20}") && phoneKey(phone) != null;
    }

    /** One key per account identifier for the failed-attempt limit, however the number was typed. */
    public static String throttleKey(String identifier) {
        String id = identifier == null ? "" : identifier.trim();
        if (!isPhone(id)) return id;
        String key = phoneKey(id);
        return "tel:" + (key == null ? id : key);
    }
}
