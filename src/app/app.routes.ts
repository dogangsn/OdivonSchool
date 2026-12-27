import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth-guard';
import { teacherGuard } from './core/guards/teacher-guard';

/**
 * The owner console is a separate app (github.com/dogangsn/OdivonSchoolAdmin,
 * environment.adminUrl) on the same Firebase project; Firestore rules are the
 * security boundary for its admin-only reads and writes.
 */
export const routes: Routes = [
  { path: '', loadComponent: () => import('./features/home/home').then(m => m.Home) },

  { path: 'giris', loadComponent: () => import('./features/auth/login/login').then(m => m.Login) },
  // Mobil uygulamadan oturum aktarımı (cloudflare/src/mobileSession.ts).
  { path: 'mobil-giris', loadComponent: () => import('./features/auth/mobile-login/mobile-login').then(m => m.MobileLogin) },
  { path: 'kayit', loadComponent: () => import('./features/auth/register/register').then(m => m.Register) },
  // E-posta doğrulama / şifre sıfırlama bağlantılarının açıldığı Odivon sayfası (Firebase'in sade sayfası yerine).
  { path: 'hesap-islem', loadComponent: () => import('./features/auth/account-action/account-action').then(m => m.AccountAction) },
  { path: 'eposta-dogrula', loadComponent: () => import('./features/auth/verify-email/verify-email').then(m => m.VerifyEmail) },
  { path: 'fiyatlandirma', loadComponent: () => import('./features/pricing/pricing').then(m => m.Pricing) },
  { path: 'paketler', redirectTo: 'fiyatlandirma', pathMatch: 'full' },
  // Yasal metinler (KVKK, gizlilik, çerez, hesap silme): mağaza uygulamaları da bu adresleri kullanır.
  { path: 'kvkk', data: { doc: 'kvkk' }, loadComponent: () => import('./features/legal/legal-page').then(m => m.LegalPage) },
  { path: 'gizlilik', data: { doc: 'gizlilik' }, loadComponent: () => import('./features/legal/legal-page').then(m => m.LegalPage) },
  { path: 'cerez-politikasi', data: { doc: 'cerez' }, loadComponent: () => import('./features/legal/legal-page').then(m => m.LegalPage) },
  { path: 'hesap-silme', data: { doc: 'hesap-silme' }, loadComponent: () => import('./features/legal/legal-page').then(m => m.LegalPage) },
  {
    path: 'odeme/sonuc',
    loadComponent: () => import('./features/payment-result/payment-result').then(m => m.PaymentResult),
  },

  // Public Test & Category Routes (Guests can solve up to 5 tests via GuestQuotaService)
  {
    path: 'kategoriler',
    loadComponent: () =>
      import('./features/test-solve/category-select/category-select').then(m => m.CategorySelect),
  },
  {
    path: 'test/:categoryId',
    loadComponent: () => import('./features/test-solve/solve/solve').then(m => m.Solve),
  },
  {
    path: 'test/:categoryId/sonuc',
    loadComponent: () => import('./features/test-solve/result/result').then(m => m.Result),
  },

  // Games (public; results are saved only for signed-in players)
  {
    path: 'oyunlar',
    loadComponent: () => import('./features/games/hub/games-hub').then(m => m.GamesHub),
  },
  // Teneffüs Oyunları (harici çok oyunculu soket oyunları + sınıf/akıllı tahta modu)
  {
    path: 'teneffus',
    title: 'Teneffüs Oyunları — Canlı Çok Oyunculu Mola Oyunları',
    loadComponent: () => import('./features/teneffus/teneffus-hub/teneffus-hub').then(m => m.TeneffusHub),
  },
  {
    path: 'teneffus/oda/:code',
    title: 'Teneffüs Odası',
    loadComponent: () => import('./features/teneffus/teneffus-room/teneffus-room').then(m => m.TeneffusRoomPage),
  },
  {
    path: 'oyun/hiz/:presetId',
    loadComponent: () => import('./features/games/speed-round/speed-round').then(m => m.SpeedRound),
  },
  {
    path: 'oyunlar/kahraman-evi',
    loadComponent: () => import('./features/games/adventure3d/hero-home').then(m => m.HeroHome),
  },
  {
    path: 'oyunlar/macera-adasi',
    loadComponent: () => import('./features/games/adventure3d/adventure-map').then(m => m.AdventureMap),
  },
  {
    path: 'oyun/macera/:game/:setId',
    loadComponent: () => import('./features/games/adventure3d/adventure-game').then(m => m.AdventureGame),
  },
  {
    path: 'oyun/eslestir/:setId',
    loadComponent: () => import('./features/games/memory-match/memory-match').then(m => m.MemoryMatch),
  },
  {
    path: 'oyun/dogru-yanlis/:setId',
    loadComponent: () => import('./features/games/true-false/true-false').then(m => m.TrueFalse),
  },
  {
    path: 'oyun/siniflandir/:setId',
    loadComponent: () => import('./features/games/sort-game/sort-game').then(m => m.SortGame),
  },
  {
    path: 'oyun/saat/:presetId',
    loadComponent: () => import('./features/games/clock/clock-game').then(m => m.ClockGame),
  },
  {
    path: 'oyun/sayi-dogrusu/:presetId',
    loadComponent: () => import('./features/games/number-line/number-line').then(m => m.NumberLine),
  },
  {
    path: 'oyun/kesir/:presetId',
    loadComponent: () => import('./features/games/fraction-pizza/fraction-pizza').then(m => m.FractionPizza),
  },
  {
    path: 'oyun/dikkat-radari/:presetId',
    loadComponent: () => import('./features/games/attention/attention-radar').then(m => m.AttentionRadar),
  },
  {
    path: 'oyun/dinle-uygula/:presetId',
    loadComponent: () => import('./features/games/attention/listen-do').then(m => m.ListenDo),
  },
  // Defter Notları + Akıllı Kütüphane (public; reading progress is saved for signed-in users)
  {
    path: 'defter-notlari',
    loadComponent: () => import('./features/notebook/notebook-list/notebook-list').then(m => m.NotebookList),
  },
  {
    path: 'defter-notlari/notlarim/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./features/notebook/my-note/my-note').then(m => m.MyNotePage),
  },
  {
    path: 'ders/:slug',
    loadComponent: () => import('./features/lesson/mini-lesson-page').then(m => m.MiniLessonPage),
  },
  {
    path: 'defter-notlari/:slug',
    loadComponent: () => import('./features/notebook/notebook-note/notebook-note').then(m => m.NotebookNote),
  },
  {
    path: 'kutuphane',
    loadComponent: () => import('./features/library/library-list/library-list').then(m => m.LibraryList),
  },
  {
    path: 'kutuphane/:bookId',
    loadComponent: () => import('./features/library/book-reader/book-reader').then(m => m.BookReader),
  },
  // Sınıf Araçları (public, browser-only: akıllı tahta için)
  { path: 'araclar', loadComponent: () => import('./features/tools/hub/tools-hub').then(m => m.ToolsHub) },
  { path: 'araclar/sans-carki', loadComponent: () => import('./features/tools/lucky-wheel/lucky-wheel').then(m => m.LuckyWheel) },
  { path: 'araclar/geri-sayim', loadComponent: () => import('./features/tools/class-timer/class-timer').then(m => m.ClassTimer) },
  { path: 'araclar/kac-ders-kaldi', loadComponent: () => import('./features/tools/lessons-left/lessons-left').then(m => m.LessonsLeft) },
  { path: 'araclar/grup', loadComponent: () => import('./features/tools/group-maker/group-maker').then(m => m.GroupMaker) },
  { path: 'araclar/kelime-avi', loadComponent: () => import('./features/tools/word-search-maker/word-search-maker').then(m => m.WordSearchMaker) },
  { path: 'araclar/ses-olcer', loadComponent: () => import('./features/tools/noise-meter/noise-meter').then(m => m.NoiseMeter) },
  { path: 'araclar/rastgele-ogrenci', loadComponent: () => import('./features/tools/random-student/random-student').then(m => m.RandomStudent) },
  { path: 'araclar/trafik-isigi', loadComponent: () => import('./features/tools/traffic-light/traffic-light').then(m => m.TrafficLight) },
  { path: 'araclar/beyaz-tahta', loadComponent: () => import('./features/tools/whiteboard/whiteboard').then(m => m.Whiteboard) },
  { path: 'araclar/goz-jimnastigi', loadComponent: () => import('./features/tools/eye-gym/eye-gym').then(m => m.EyeGym) },
  { path: 'araclar/oturma-plani', loadComponent: () => import('./features/tools/seating-plan/seating-plan').then(m => m.SeatingPlan) },
  { path: 'araclar/puan-tablosu', loadComponent: () => import('./features/tools/scoreboard/scoreboard').then(m => m.Scoreboard) },
  { path: 'araclar/zar', loadComponent: () => import('./features/tools/dice/dice').then(m => m.Dice) },
  { path: 'araclar/ders-akisi', loadComponent: () => import('./features/tools/lesson-flow/lesson-flow').then(m => m.LessonFlow) },
  { path: 'araclar/nefes-molasi', loadComponent: () => import('./features/tools/breathing/breathing').then(m => m.Breathing) },
  { path: 'araclar/grafik-hesap-makinesi', loadComponent: () => import('./features/tools/graphing-calc/graphing-calc').then(m => m.GraphingCalc) },
  { path: 'araclar/islem-kagidi', loadComponent: () => import('./features/tools/worksheet-maker/worksheet-maker').then(m => m.WorksheetMaker) },
  { path: 'araclar/takdir-tesekkur', title: 'Takdir – Teşekkür ve Ortalama Hesaplayıcı', loadComponent: () => import('./features/tools/grade-average/grade-average-tool').then(m => m.GradeAverageTool) },
  { path: 'araclar/periyodik-tablo', title: 'İnteraktif Periyodik Tablo', loadComponent: () => import('./features/tools/periodic-table/periodic-table-tool').then(m => m.PeriodicTableTool) },
  { path: 'araclar/pomodoro', title: 'Pomodoro ve Odaklanma Sayacı', loadComponent: () => import('./features/tools/pomodoro/pomodoro-tool').then(m => m.PomodoroTool) },
  { path: 'araclar/birim-cevirici', title: 'Birim Çevirici', loadComponent: () => import('./features/tools/unit-converter/unit-converter-tool').then(m => m.UnitConverterTool) },
  { path: 'araclar/kelime-bulutu', title: 'Kelime Bulutu ve Çıkış Bileti', loadComponent: () => import('./features/tools/word-cloud/word-cloud-tool').then(m => m.WordCloudTool) },
  {
    path: 'okuma-kurdu',
    loadComponent: () => import('./features/bookworm/bookworm-page').then(m => m.BookwormPage),
  },
  {
    path: 'evraklar',
    loadComponent: () => import('./features/documents/annual-plan-page').then(m => m.AnnualPlanPage),
  },
  // Sesli Okuma Koçu (public; results are saved only for signed-in readers)
  {
    path: 'okuma',
    loadComponent: () => import('./features/games/reading/reading-list/reading-list').then(m => m.ReadingList),
  },
  {
    path: 'okuma/gunun-okumasi',
    loadComponent: () => import('./features/games/reading/daily/daily-reading').then(m => m.DailyReading),
  },
  {
    path: 'okuma/:textId',
    loadComponent: () => import('./features/games/reading/reader/reader').then(m => m.Reader),
  },
  {
    path: 'oyun/yarisma/:categoryId',
    loadComponent: () => import('./features/games/quiz/quiz').then(m => m.Quiz),
  },

  {
    path: 'soru-coz',
    canActivate: [authGuard],
    loadComponent: () => import('./features/photo-solve/photo-solve').then(m => m.PhotoSolve),
  },
  {
    path: 'program',
    canActivate: [authGuard],
    loadComponent: () => import('./features/study-plan/study-plan-page').then(m => m.StudyPlanPage),
  },
  {
    path: 'deneme',
    canActivate: [authGuard],
    loadComponent: () => import('./features/deneme/deneme-hub').then(m => m.DenemeHub),
  },
  {
    path: 'deneme/haftalik',
    canActivate: [authGuard],
    loadComponent: () => import('./features/mock-exam/mock-exam-page').then(m => m.MockExamPage),
  },
  {
    path: 'yazili',
    canActivate: [authGuard],
    loadComponent: () => import('./features/yazili/yazili-hub').then(m => m.YaziliHub),
  },
  {
    path: 'yazili/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./features/yazili/yazili-play').then(m => m.YaziliPlay),
  },
  {
    path: 'deneme/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./features/deneme/deneme-play').then(m => m.DenemePlay),
  },
  {
    path: 'veli',
    canActivate: [authGuard],
    loadComponent: () => import('./features/parent/parent-home').then(m => m.ParentHome),
  },
  {
    path: 'ogretmen',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/home/teacher-home').then(m => m.TeacherHome),
  },
  // Minik (okul öncesi): public, progress is saved for a signed-in child.
  { path: 'davet', canActivate: [authGuard], title: 'Arkadaşını davet et', loadComponent: () => import('./features/referral/invite-page').then(m => m.InvitePage) },
  { path: 'minik', loadComponent: () => import('./features/minik/minik-home').then(m => m.MinikHome) },
  { path: 'minik/:id', loadComponent: () => import('./features/minik/minik-play').then(m => m.MinikPlay) },
  { path: 'konu/:slug', loadComponent: () => import('./features/hero-lesson/hero-lesson-page').then(m => m.HeroLessonPage) },
  { path: 'canlandirmalar', loadComponent: () => import('./features/animations3d/anim-list').then(m => m.AnimList) },
  { path: 'canlandirma/:slug', loadComponent: () => import('./features/animations3d/anim-page').then(m => m.AnimPage) },
  { path: 'osmanli-tarihi', title: 'Osmanlı Tarihi ve Padişahları', loadComponent: () => import('./features/ottoman-history/ottoman-history').then(m => m.OttomanHistoryPage) },
  { path: 'osmanli-tarihi/:slug', loadComponent: () => import('./features/ottoman-history/ottoman-history').then(m => m.OttomanHistoryPage) },
  { path: 'bilim-insanlari', title: 'Bilim İnsanları, Biyografi ve Buluşları', loadComponent: () => import('./features/scientists/scientists').then(m => m.ScientistsPage) },
  { path: 'bilim-insanlari/:slug', loadComponent: () => import('./features/scientists/scientists').then(m => m.ScientistsPage) },
  { path: 'lgs', loadComponent: () => import('./features/lgs/lgs-page').then(m => m.LgsPage) },
  { path: 'lgs/:year', redirectTo: 'sinav/lgs/:year' },
  { path: 'yks', loadComponent: () => import('./features/exam-sim/yks-page').then(m => m.YksPage) },
  { path: 'kpss', loadComponent: () => import('./features/kpss/kpss-page').then(m => m.KpssPage) },
  { path: 'puan-hesaplama', title: 'LGS, YKS ve KPSS Puan Hesaplama', loadComponent: () => import('./features/score-calculator/score-calculator').then(m => m.ScoreCalculatorPage) },
  { path: 'lig', canActivate: [authGuard], title: 'Haftalık XP Ligleri', loadComponent: () => import('./features/league/league-page').then(m => m.LeaguePage) },
  { path: 'sinav/:exam/:paper', canActivate: [authGuard], loadComponent: () => import('./features/exam-sim/exam-sim').then(m => m.ExamSim) },
  {
    path: 'simulasyonlar',
    loadComponent: () => import('./features/simulations/sim-list').then(m => m.SimList),
  },
  {
    path: 'simulasyon/:slug',
    loadComponent: () => import('./features/simulations/sim-page').then(m => m.SimPage),
  },
  {
    path: 'okul',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/school/school-page').then(m => m.SchoolPage),
  },
  {
    path: 'ogretmen/sinif/:classId',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/class-detail/class-detail').then(m => m.ClassDetail),
  },
  {
    path: 'ogretmen/icerik',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/content-list/content-list').then(m => m.ContentList),
  },
  {
    path: 'ogretmen/icerik/yeni',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/content-editor/content-editor').then(m => m.ContentEditor),
  },
  {
    path: 'ogretmen/icerik/:id',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/content-editor/content-editor').then(m => m.ContentEditor),
  },
  {
    path: 'ogretmen/sorular',
    canActivate: [teacherGuard],
    loadComponent: () =>
      import('./features/teacher/question-bank/question-list/question-list').then(m => m.QuestionList),
  },
  {
    path: 'ogretmen/sorular/uret',
    canActivate: [teacherGuard],
    loadComponent: () =>
      import('./features/teacher/question-bank/ai-generator/ai-generator').then(m => m.AiQuestionGenerator),
  },
  {
    // ':id' is 'yeni' for a new question; one route so "kaydet ve yeni" keeps the konu.
    path: 'ogretmen/sorular/:id',
    canActivate: [teacherGuard],
    loadComponent: () =>
      import('./features/teacher/question-bank/question-editor/question-editor').then(m => m.QuestionEditor),
  },
  {
    path: 'ogretmen/sinav/yeni',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/exam-builder/exam-builder').then(m => m.ExamBuilder),
  },
  {
    path: 'ogretmen/sinif/:classId/sinav/:assignmentId',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/exam-report/exam-report').then(m => m.ExamReport),
  },
  {
    path: 'ogretmen/sunumlar',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/decks/deck-editor').then(m => m.DeckEditor),
  },
  {
    path: 'ogretmen/sunum/:id',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/decks/deck-editor').then(m => m.DeckEditor),
  },
  {
    path: 'ogretmen/sunum/:id/sun',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/decks/deck-present').then(m => m.DeckPresent),
  },
  {
    path: 'ogretmen/sinav-analizi',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/print/exam-analysis/exam-analysis').then(m => m.ExamAnalysis),
  },
  {
    path: 'ogretmen/asistan',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/assistant/teacher-assistant').then(m => m.TeacherAssistant),
  },
  {
    path: 'ogretmen/kutuphane',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/library/shared-library').then(m => m.SharedLibrary),
  },
  {
    path: 'ogretmen/ders-programi',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/timetable/teacher-timetable').then(m => m.TeacherTimetable),
  },
  {
    path: 'ogretmen/rubrikler',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/rubrics/rubric-library').then(m => m.RubricLibrary),
  },
  {
    path: 'ogretmen/olcek-yazdir',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/print/rubric-print/rubric-print').then(m => m.RubricPrint),
  },
  {
    path: 'ogretmen/optik',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/omr/omr-page').then(m => m.OmrPage),
  },
  {
    path: 'ogretmen/odev/yeni',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/assignment-builder/assignment-builder').then(m => m.AssignmentBuilder),
  },
  {
    path: 'ogretmen/sinif/:classId/yazili/:assignmentId',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/written-review/written-review').then(m => m.WrittenReview),
  },
  {
    path: 'ogretmen/yazili',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/print/paper-exam/paper-exam').then(m => m.PaperExam),
  },
  {
    path: 'ogretmen/sinif/:classId/karne-gorusu',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/report-comments/report-comments').then(m => m.ReportCommentsPage),
  },
  {
    path: 'ogretmen/sinif/:classId/analiz',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/analysis/analysis-hub').then(m => m.AnalysisHub),
  },
  {
    path: 'ogretmen/sinif/:classId/analiz/kayit/:recordId',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/analysis/analysis-entry').then(m => m.AnalysisEntryPage),
  },
  {
    path: 'ogretmen/sinif/:classId/analiz/rapor/:reportId',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/print/analysis-report/analysis-report').then(m => m.AnalysisReportPage),
  },
  {
    path: 'ogretmen/analiz-sablonlari',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/analysis/analysis-templates').then(m => m.AnalysisTemplates),
  },
  {
    path: 'ogretmen/evrak-paketi',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/documents/doc-pack').then(m => m.DocPack),
  },
  {
    path: 'ogretmen/sinif/:classId/kart-tara',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/answer-cards/card-scan').then(m => m.CardScan),
  },
  {
    path: 'ogretmen/sinif/:classId/cevap-kartlari',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/teacher/answer-cards/card-print').then(m => m.CardPrint),
  },
  {
    path: 'ogretmen/sinif/:classId/kartlar',
    canActivate: [teacherGuard],
    loadComponent: () =>
      import('./features/teacher/print/login-cards/login-cards').then(m => m.LoginCards),
  },
  {
    path: 'ogretmen/sinif/:classId/rapor',
    canActivate: [teacherGuard],
    loadComponent: () =>
      import('./features/teacher/print/parent-report/parent-report').then(m => m.ParentReport),
  },
  {
    path: 'ogretmen/canli/:classId/:sessionId',
    canActivate: [teacherGuard],
    loadComponent: () => import('./features/live/live-host/live-host').then(m => m.LiveHost),
  },
  {
    path: 'sunum/:classId/:sessionId',
    canActivate: [authGuard],
    loadComponent: () => import('./features/deck-follow/deck-follow').then(m => m.DeckFollow),
  },
  {
    path: 'canli/:classId/:sessionId',
    canActivate: [authGuard],
    loadComponent: () => import('./features/live/live-play/live-play').then(m => m.LivePlay),
  },
  {
    path: 'radar',
    canActivate: [authGuard],
    title: 'Yanlış Tespit Radarı',
    loadComponent: () => import('./features/radar/radar-page').then(m => m.RadarPage),
  },
  {
    path: 'tekrar',
    canActivate: [authGuard],
    loadComponent: () => import('./features/review/smart-review/smart-review').then(m => m.SmartReview),
  },
  {
    path: 'duello',
    canActivate: [authGuard],
    title: 'Düello',
    loadComponent: () => import('./features/duel-live/duel-hub/duel-hub').then(m => m.DuelHub),
  },
  // Eski (sınıf içi, link ile) düello kurma sayfası yeni merkeze yönlenir; açık eski düellolar aşağıdaki rotada sürer.
  { path: 'duello/yeni', redirectTo: 'duello' },
  {
    path: 'duello/:code',
    canActivate: [authGuard],
    title: 'Canlı düello',
    loadComponent: () => import('./features/duel-live/duel-live-room/duel-live-room').then(m => m.DuelLiveRoom),
  },
  {
    path: 'arkadaslar',
    canActivate: [authGuard],
    title: 'Arkadaşlarım',
    loadComponent: () => import('./features/duel-live/friends-page/friends-page').then(m => m.FriendsPage),
  },
  {
    path: 'duello/:classId/:duelId',
    canActivate: [authGuard],
    loadComponent: () => import('./features/duel/duel-room/duel-room').then(m => m.DuelRoom),
  },
  {
    path: 'odev/:classId/:assignmentId',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/assignments/assignment-play/assignment-play').then(m => m.AssignmentPlay),
  },

  {
    path: 'panel',
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'anasayfa', pathMatch: 'full' },
      {
        path: 'anasayfa',
        loadComponent: () =>
          import('./features/user-panel/dashboard/dashboard').then(m => m.Dashboard),
      },
      {
        path: 'gecmis',
        loadComponent: () =>
          import('./features/user-panel/test-history/test-history').then(m => m.TestHistory),
      },
      {
        path: 'favorilerim',
        title: 'Favori Sorularım',
        loadComponent: () =>
          import('./features/user-panel/bookmarks/bookmarks').then(m => m.BookmarksPage),
      },
      {
        path: 'profil',
        loadComponent: () => import('./features/user-panel/profile/profile').then(m => m.Profile),
      },
      // Aliases for links pointing to /panel/kategoriler and /panel/test/...
      {
        path: 'kategoriler',
        loadComponent: () =>
          import('./features/test-solve/category-select/category-select').then(m => m.CategorySelect),
      },
      {
        path: 'test/:categoryId',
        loadComponent: () => import('./features/test-solve/solve/solve').then(m => m.Solve),
      },
      {
        path: 'test/:categoryId/sonuc',
        loadComponent: () => import('./features/test-solve/result/result').then(m => m.Result),
      },
    ],
  },

  { path: '**', loadComponent: () => import('./features/not-found/not-found').then(m => m.NotFound) },
];
