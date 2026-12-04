
import express from 'express';

import rateLimit from 'express-rate-limit';

import {

    start,

    answer,

    quit,

    report

} from '../controllers/detectiveController.js';


const router = express.Router();


// Protection contre les requetes excessives

const startLimiter = rateLimit({

    windowMs: 60 * 1000,

    max: 10

});


const answerLimiter = rateLimit({

    windowMs: 60 * 1000,

    max: 30

});


const quitLimiter = rateLimit({

    windowMs: 60 * 1000,

    max: 10

});


// Protection des donnees privees

router.use((req, res, next) => {

    res.set('Cache-Control', 'no-store');

    next();

});


// Routes principales

router.post(

    '/start',

    startLimiter,

    start

);


router.post(

    '/answer',

    answerLimiter,

    answer

);


router.post(

    '/quit',

    quitLimiter,

    quit

);


router.get(

    '/:id/report',

    report

);


export default router;
