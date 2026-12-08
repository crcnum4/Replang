import { Hono } from 'hono';
import { authRoutes } from './auth.routes';
import { lpRoutes } from './learningPair.routes';
import { srsStageRoutes } from './srsStage.routes';
import { userLearnProgRoutes } from './userLearnProg.routes';
import { itemRoutes } from './item.routes';
import { userItemProgRoutes } from './userItemProg.routes';
import { itemReviewRoutes } from './itemReview.routes';

export const apiV1 = new Hono();

apiV1.route('/auth', authRoutes);
apiV1.route('/learning-pairs', lpRoutes);
apiV1.route('/srs-stages', srsStageRoutes);
apiV1.route('/language-progress', userLearnProgRoutes);
apiV1.route('/items', itemRoutes)
apiV1.route('/item-progress', userItemProgRoutes)
apiV1.route('/item-review', itemReviewRoutes)