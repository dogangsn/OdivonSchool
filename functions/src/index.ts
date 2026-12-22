import * as admin from 'firebase-admin';

admin.initializeApp();

export { generateQuestions } from './generateQuestions';
export { reviewQuestion, setUserRole } from './reviewQuestions';
export { dailyDigest } from './digest';
export { teacherWeeklyEmail } from './teacherWeekly';
// Not: kitapPdf, paytrStart/paytrResult ve 5 AI callable (askOdi, solvePhoto,
// teacherAiQuestions, summarizeBookPage, teacherAssistant) artık Cloudflare Worker'da
// (cloudflare/src/index.ts) çalışır; çift dağıtımı önlemek için buradan kaldırıldı.
