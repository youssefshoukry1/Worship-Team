import { Geist, Geist_Mono, Noto_Naskh_Arabic } from "next/font/google";
import "./globals.css";
import UserContextProvider from "./context/User_Context";
import HymnsContextProvider from "./context/Hymns_Context";
import { LanguageProvider } from "./context/LanguageContext";
import { ThemeProvider } from "./context/ThemeContext";
import SmoothScroll from "./SmoothScroll"
import ServiceWorkerRegistry from "./components/ServiceWorkerRegistry";
import ToastContainer from "./components/ToastContainer";
import ReactQueryProvider from "../app/utils/ReactQueryProvider";
import CapgoUpdater from "./CapgoUpdater";
import WaslaSplashIntro from "./components/WaslaSplashIntro";
import AppAuthGatekeeper from "./components/AppAuthGatekeeper";
import PrayerBackupLifecycle from "./components/PrayerBackupLifecycle";
import PrayerSessionProvider from './pray/PrayerSessionProvider';
import PrayerSyncLifecycle from "./components/PrayerSyncLifecycle";
import BillingLifecycle from './components/BillingLifecycle';
import AndroidBackNavigation from './components/AndroidBackNavigation';
import IOSBackNavigation from './components/IOSBackNavigation';
import TestimonyFeedProvider from './components/testimonies/TestimonyFeedProvider';
import { otaLaunchScript } from './utils/otaLaunchScript';
import { getApiBaseUrl } from './utils/apiBase';

const geistSans = Geist({
    variable: "--font-geist-sans",
    subsets: ["latin"],
});

const geistMono = Geist_Mono({
    variable: "--font-geist-mono",
    subsets: ["latin"],
});

const notoNaskhArabic = Noto_Naskh_Arabic({
    variable: "--font-noto-naskh-arabic",
    subsets: ["arabic"],
    weight: ["400", "500", "600", "700"],
});

// Keep Geist's Latin face ahead of the Arabic font and its system fallbacks.
const uiFontStyle = { "--font-ui-latin": geistSans.style.fontFamily.split(",")[0] };

export const metadata = {
    title: "Wasla",
    description: "وصلة - كتاب ترانيم - الكتاب المقدس",
    icons: {
        icon: "/wasla.jpg", // هيظهر بدل أي favicon افتراضي
    },
};


export default function RootLayout({
    children,
}) {
    return (
        <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${notoNaskhArabic.variable}`} style={uiFontStyle} suppressHydrationWarning>
            <head>
                <meta name="theme-color" content="#060b13" />
                <script dangerouslySetInnerHTML={{ __html: otaLaunchScript(getApiBaseUrl()) }} />
                <script
                    dangerouslySetInnerHTML={{
                        __html: `(function () {
                            var root = document.documentElement;
                            window.__wasla_allow_ui_animation_requests = false;
                            try {
                                var launchKey = "wasla_ui_animation_launch";
                                var launch = sessionStorage.getItem(launchKey);
                                if (launch !== "first" && launch !== "returning") {
                                    // Read the old splash baseline before startup can write it for a fresh install.
                                    launch = localStorage.getItem(launchKey) || localStorage.getItem("wasla_splash_version")
                                        ? "returning" : "first";
                                    sessionStorage.setItem(launchKey, launch);
                                    localStorage.setItem(launchKey, "opened");
                                }
                                window.__wasla_allow_ui_animation_requests = launch === "returning";
                            } catch (_) {}
                            var language = /^ar(?:-|$)/i.test(navigator.language) ? "ar" : "en";
                            try {
                                var saved = localStorage.getItem("app-language");
                                if (["en", "ar", "de"].includes(saved)) language = saved;
                                else localStorage.setItem("app-language", language);
                            } catch (_) {}
                            root.lang = language;
                            root.dataset.startupLanguage = language;
                            try {
                                var dark = localStorage.getItem("taspe7_theme") === "dark";
                                root.classList.toggle("dark", dark);
                                root.dataset.theme = dark ? "dark" : "light";
                                document.querySelector('meta[name="theme-color"]').setAttribute("content", dark ? "#090c0f" : "#060b13");
                                root.dataset.startupSession = localStorage.getItem("user_Taspe7_Token") && localStorage.getItem("user_Taspe7_Username") ? "returning" : "guest";
                            } catch (_) {}
                        })();`
                    }}
                />
            </head>
            <body
                className="antialiased text-white min-h-dvh"
            >
                <WaslaSplashIntro />
                <ServiceWorkerRegistry />
                <ToastContainer />
                <SmoothScroll>
                    <ReactQueryProvider>
                        <ThemeProvider>
                            <LanguageProvider>
                                <UserContextProvider>
                                    <AndroidBackNavigation />
                                    <IOSBackNavigation />
                                    <CapgoUpdater />
                                    <PrayerBackupLifecycle />
                                    <PrayerSyncLifecycle />
                                    <BillingLifecycle />
                                    <PrayerSessionProvider><TestimonyFeedProvider><HymnsContextProvider>
                                        <AppAuthGatekeeper>
                                            <main>
                                                {children}
                                            </main>
                                        </AppAuthGatekeeper>
                                    </HymnsContextProvider></TestimonyFeedProvider></PrayerSessionProvider>
                                </UserContextProvider>
                            </LanguageProvider>
                        </ThemeProvider>
                    </ReactQueryProvider>
                </SmoothScroll>


            </body>
        </html>
    );
}
