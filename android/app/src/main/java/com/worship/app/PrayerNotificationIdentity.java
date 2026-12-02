package com.worship.app;

import java.text.BreakIterator;
import java.util.Locale;
import java.util.Map;

final class PrayerNotificationIdentity {
    static boolean isFriendActivity(String type) {
        return "FRIEND_REQUEST_RECEIVED".equals(type) || "FRIEND_REQUEST_ACCEPTED".equals(type);
    }

    static boolean supports(String type) {
        return isFriendActivity(type) || "TESTIMONY_LOVED".equals(type) || "PRAY_SHARED".equals(type) || "PRAY_CONFIRMED".equals(type) || "PRAY_REPLY_LOVED".equals(type);
    }

    static String destination(Map<String, String> data) {
        if ("TESTIMONY_LOVED".equals(data.get("type"))) {
            String note = data.getOrDefault("testimonyId", "");
            return note.matches("[a-fA-F0-9]{24}") ? "/friends/?note=" + note : "/friends/";
        }
        if ("PRAY_REPLY_LOVED".equals(data.get("type"))) {
            String share = data.getOrDefault("shareId", "");
            if (share.matches("[a-zA-Z0-9_-]{1,100}")) return "/pray/?notificationType=PRAY_REPLY_LOVED&shareId=" + share;
        }
        return isFriendActivity(data.get("type")) ? "/friends" : "/pray";
    }

    static String notificationTag(Map<String, String> data, String fallback) {
        if ("TESTIMONY_LOVED".equals(data.get("type"))) {
            return "testimony:" + data.getOrDefault("testimonyId", fallback) + ":" + data.getOrDefault("actorId", fallback);
        }
        boolean friend = isFriendActivity(data.get("type"));
        return (friend ? "friend:" : "prayer:") + data.get("type") + ":"
            + data.getOrDefault(friend ? "actorId" : "shareId", fallback);
    }

    static boolean isAnonymous(Map<String, String> data) {
        String type = data.get("type");
        return ("PRAY_SHARED".equals(type) || "PRAY_REPLY_LOVED".equals(type)) && Boolean.parseBoolean(data.get("isAnonymous"));
    }

    static String title(Map<String, String> data) {
        if (isAnonymous(data)) return "anonymously user";
        String name = data.getOrDefault("title", "A friend").trim();
        return name.isEmpty() ? "A friend" : name;
    }

    static String initial(String name) {
        String value = name.trim().replaceFirst("^@+", "");
        if (value.isEmpty()) return "?";
        BreakIterator iterator = BreakIterator.getCharacterInstance(Locale.ROOT);
        iterator.setText(value);
        return value.substring(0, iterator.next()).toUpperCase(Locale.ROOT);
    }
}
