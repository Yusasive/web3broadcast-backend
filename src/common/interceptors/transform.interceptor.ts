import {
    Injectable,
    NestInterceptor,
    ExecutionContext,
    CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface TransformedResponse<T> {
    success: boolean;
    data: T;
    meta?: Record<string, any>;
}

@Injectable()
export class TransformInterceptor<T>
    implements NestInterceptor<T, TransformedResponse<T>> {
    intercept(
        context: ExecutionContext,
        next: CallHandler,
    ): Observable<TransformedResponse<T>> {
        return next.handle().pipe(
            map((data) => {
                // If the response already has a `success` property, pass through
                if (data && typeof data === 'object' && 'success' in data) {
                    return data;
                }

                // If the data has a `meta` property, extract it
                if (data && typeof data === 'object' && 'data' in data && 'meta' in data) {
                    return {
                        success: true,
                        data: data.data,
                        meta: data.meta,
                    };
                }

                return {
                    success: true,
                    data,
                };
            }),
        );
    }
}
