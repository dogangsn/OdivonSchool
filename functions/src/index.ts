import * as admin from 'firebase-admin';

admin.initializeApp();

export { generateQuestions } from './generateQuestions';
export { reviewQuestion, setUserRole } from './reviewQuestions';
export { adminEmailStatus, adminSetEmailVerified, adminVerifyAllEmails, adminSendVerificationEmail } from './adminEmail';
export { dailyDigest } from './digest';
export { teacherWeeklyEmail } from './teacherWeekly';
export { kitapPdf } from './bookProxy';
export { paytrStart, paytrCallback } from './paytr';
export { teacherAiQuestions, askOdi, solvePhoto, summarizeBookPage, teacherAssistant } from './aiTools';
