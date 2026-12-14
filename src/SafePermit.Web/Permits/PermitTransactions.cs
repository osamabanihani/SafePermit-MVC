using Microsoft.EntityFrameworkCore;
using SafePermit.Data;

namespace SafePermit.Web.Permits;

/// <summary>Keeps status, evidence, audit and queued mail in one transaction. A retry starts with the tracked values from before the failed attempt.</summary>
internal static class PermitTransactions
{
    public static async Task<T> ExecuteAsync<T>(SafePermitDbContext db, Func<Task<T>> work, Func<T, bool> commit, CancellationToken cancel)
    {
        var before = db.ChangeTracker.Entries().Select(entry => new
        {
            entry.Entity,
            entry.State,
            Current = entry.CurrentValues.Clone(),
            Original = entry.OriginalValues.Clone(),
            Modified = entry.Properties.Where(p => p.IsModified).Select(p => p.Metadata.Name).ToArray(),
        }).ToList();

        void Restore()
        {
            db.ChangeTracker.Clear();
            foreach (var snapshot in before)
            {
                var entry = db.Entry(snapshot.Entity);
                entry.CurrentValues.SetValues(snapshot.Current);
                entry.State = snapshot.State == EntityState.Modified ? EntityState.Unchanged : snapshot.State;
                entry.OriginalValues.SetValues(snapshot.Original);
                foreach (var property in snapshot.Modified) entry.Property(property).IsModified = true;
            }
        }

        return await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            try
            {
                await using var transaction = await db.Database.BeginTransactionAsync(cancel);
                var result = await work();
                if (commit(result)) await transaction.CommitAsync(cancel);
                else
                {
                    await transaction.RollbackAsync(cancel);
                    Restore();
                }
                return result;
            }
            catch
            {
                Restore();
                throw;
            }
        });
    }
}
