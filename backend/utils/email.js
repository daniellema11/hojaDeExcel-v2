const nodemailer = require('nodemailer');

function getMailerTransport() {
    const host = process.env.MAIL_HOST;
    const port = parseInt(process.env.MAIL_PORT || '587', 10);
    const user = process.env.MAIL_USER;
    const pass = process.env.MAIL_PASS;
    const secure = String(process.env.MAIL_SECURE || '').toLowerCase() === 'true';

    if (!host || !user || !pass) {
        throw new Error('Config SMTP incompleta');
    }

    return nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass }
    });
}

async function sendEmail({ to, subject, html, text }) {
    const transporter = getMailerTransport();
    const from = process.env.MAIL_FROM || process.env.MAIL_USER;

    await transporter.sendMail({
        from,
        to,
        subject,
        text,
        html
    });
}

module.exports = { sendEmail };
