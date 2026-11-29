import { afterEach, describe, it, expect, vi } from 'vitest';
import { Server } from '../src/server.ts';
import sequelizeConnection from '../src/conf/sequelize.connection.ts';
import { startReservationExpiryJob } from '../src/jobs/reservationExpiry.job.ts';

vi.mock('../src/server.ts');
// The reservation job would query the real database; here it only has to be started.
vi.mock('../src/jobs/reservationExpiry.job.ts', () => ({ startReservationExpiryJob: vi.fn() }));
vi.mock('../src/conf/sequelize.connection.ts',
  () => ({
  default: {
    connect: vi.fn().mockResolvedValue(undefined),
    getSequelize: vi.fn(() => ({
      define: vi.fn(() => ({})),
    })),
  },
})
)
describe('app.ts config testing', ()=>{
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('should start sever',async ()=>{
        // Outside the tests (development, production) the 72-hour job starts with the server.
        vi.stubEnv('NODE_ENV', 'development');
        const dbSpy = vi.spyOn(sequelizeConnection, 'connect');
        await import("../src/app.ts");

        expect(dbSpy).toHaveBeenCalledTimes(1);
        expect(Server).toHaveBeenCalledTimes(1);
        expect(Server).toHaveBeenCalledWith({
            port:Number(process.env.PORT),
            routes: expect.any(Function)
        });
        expect(Server.prototype.start).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => expect(startReservationExpiryJob).toHaveBeenCalledTimes(1));
    });

    it('does not start the 72-hour job while the tests run', async () => {
        // A fresh app.ts with fresh mocks (the ones imported at the top belong to the first test).
        vi.resetModules();
        vi.stubEnv('NODE_ENV', 'test');
        const { Server: FreshServer } = await import('../src/server.ts');
        const { startReservationExpiryJob: freshJob } = await import('../src/jobs/reservationExpiry.job.ts');

        await import("../src/app.ts");
        await vi.waitFor(() => expect(FreshServer.prototype.start).toHaveBeenCalledTimes(1));

        expect(freshJob).not.toHaveBeenCalled();
    });
});
