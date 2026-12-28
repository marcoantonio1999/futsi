import { rateLimit } from 'express-rate-limit';

const jsonLimitMessage = {
  status: 'error',
  message: 'Demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo.',
};

export const apiRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonLimitMessage,
});

export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'error',
    message: 'Demasiados intentos de inicio de sesión. Espera 15 minutos.',
  },
});

export const emailRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'error',
    message: 'Se alcanzó el límite de envíos de correo. Inténtalo más tarde.',
  },
});
