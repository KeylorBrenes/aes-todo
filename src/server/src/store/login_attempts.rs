use sqlx::SqlitePool;

const MILLIS_PER_SECOND: u64 = 1000;

/// Segundos que faltan para el fin del bloqueo, redondeados hacia arriba y nunca menos de 1,
/// o `None` si no hay bloqueo o ya venció.
pub async fn locked_for(pool: &SqlitePool) -> Result<Option<u64>, sqlx::Error> {
    let remaining_millis: Option<i64> = sqlx::query_scalar(
        "SELECT CASE WHEN locked_until IS NULL THEN NULL \
         ELSE CAST(round((julianday(locked_until) - julianday('now')) * 86400000.0) AS INTEGER) \
         END FROM login_attempts WHERE id = 1",
    )
    .fetch_one(pool)
    .await?;

    Ok(remaining_millis.and_then(remaining_seconds))
}

/// Pasa los milisegundos que faltan a segundos, redondeados hacia arriba.
/// Devuelve `None` si son 0 o negativos.
fn remaining_seconds(millis: i64) -> Option<u64> {
    u64::try_from(millis)
        .ok()
        .filter(|millis| *millis > 0)
        .map(|millis| millis.div_ceil(MILLIS_PER_SECOND))
}

/// Suma un fallo seguido. Si llega a `max_failures`, en la misma sentencia reinicia el contador
/// y fija el fin del bloqueo, y devuelve los segundos de bloqueo; si no, devuelve `None`.
pub async fn record_failure(
    pool: &SqlitePool,
    max_failures: u32,
    lockout_seconds: u64,
) -> Result<Option<u64>, sqlx::Error> {
    let locked: bool = sqlx::query_scalar(
        "UPDATE login_attempts SET \
           failures = CASE WHEN failures + 1 >= ?1 THEN 0 ELSE failures + 1 END, \
           locked_until = CASE WHEN failures + 1 >= ?1 \
             THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?2) \
             ELSE locked_until END \
         WHERE id = 1 RETURNING failures = 0",
    )
    .bind(max_failures)
    .bind(format!("+{lockout_seconds} seconds"))
    .fetch_one(pool)
    .await?;

    Ok(locked.then_some(lockout_seconds))
}

/// Pone el contador de fallos en 0 y quita el bloqueo.
pub async fn clear(pool: &SqlitePool) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE login_attempts SET failures = 0, locked_until = NULL WHERE id = 1")
        .execute(pool)
        .await?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store;
    use tempfile::TempDir;

    const MAX: u32 = 5;
    const LOCKOUT: u64 = 60;

    async fn open_pool() -> (SqlitePool, TempDir) {
        let dir = TempDir::new().unwrap();
        let url = format!("sqlite:{}", dir.path().join("aes-todo.db").display());
        let pool = store::open(&url).await.unwrap();

        (pool, dir)
    }

    async fn failures(pool: &SqlitePool) -> i64 {
        sqlx::query_scalar("SELECT failures FROM login_attempts WHERE id = 1")
            .fetch_one(pool)
            .await
            .unwrap()
    }

    async fn lock_until_offset(pool: &SqlitePool, offset: &str) {
        sqlx::query(
            "UPDATE login_attempts \
             SET locked_until = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)",
        )
        .bind(offset)
        .execute(pool)
        .await
        .unwrap();
    }

    #[tokio::test]
    async fn sin_fallos_no_hay_bloqueo() {
        let (pool, _dir) = open_pool().await;

        assert_eq!(locked_for(&pool).await.unwrap(), None);
        assert_eq!(failures(&pool).await, 0);
    }

    #[tokio::test]
    async fn los_cuatro_primeros_fallos_se_suman_sin_bloquear() {
        let (pool, _dir) = open_pool().await;

        for expected in 1..MAX {
            assert_eq!(record_failure(&pool, MAX, LOCKOUT).await.unwrap(), None);
            assert_eq!(failures(&pool).await, i64::from(expected));
        }

        assert_eq!(locked_for(&pool).await.unwrap(), None);
    }

    #[tokio::test]
    async fn el_quinto_fallo_bloquea_y_reinicia_el_contador() {
        let (pool, _dir) = open_pool().await;
        for _ in 1..MAX {
            record_failure(&pool, MAX, LOCKOUT).await.unwrap();
        }

        let locked = record_failure(&pool, MAX, LOCKOUT).await.unwrap();

        assert_eq!(locked, Some(LOCKOUT));
        assert_eq!(failures(&pool).await, 0);
        let remaining = locked_for(&pool).await.unwrap().unwrap();
        assert!((30..=LOCKOUT).contains(&remaining), "faltan {remaining}");
    }

    #[test]
    fn los_segundos_que_faltan_se_redondean_hacia_arriba_y_valen_al_menos_uno() {
        for millis in [1, 200, 999, 1000] {
            assert_eq!(remaining_seconds(millis), Some(1), "con {millis} ms");
        }
        for millis in [1001, 1500, 2000] {
            assert_eq!(remaining_seconds(millis), Some(2), "con {millis} ms");
        }
    }

    #[test]
    fn sin_tiempo_por_delante_no_hay_bloqueo() {
        for millis in [0, -1, i64::MIN] {
            assert_eq!(remaining_seconds(millis), None, "con {millis} ms");
        }
    }

    #[tokio::test]
    async fn un_bloqueo_vencido_ya_no_cuenta() {
        let (pool, _dir) = open_pool().await;
        lock_until_offset(&pool, "-1 seconds").await;

        assert_eq!(locked_for(&pool).await.unwrap(), None);
    }

    #[tokio::test]
    async fn clear_reinicia_los_fallos_y_quita_el_bloqueo() {
        let (pool, _dir) = open_pool().await;
        record_failure(&pool, MAX, LOCKOUT).await.unwrap();
        lock_until_offset(&pool, "+60 seconds").await;
        assert!(locked_for(&pool).await.unwrap().is_some());

        clear(&pool).await.unwrap();

        assert_eq!(locked_for(&pool).await.unwrap(), None);
        assert_eq!(failures(&pool).await, 0);
    }

    #[tokio::test]
    async fn un_fallo_tras_el_bloqueo_empieza_la_cuenta_desde_uno() {
        let (pool, _dir) = open_pool().await;
        for _ in 0..MAX {
            record_failure(&pool, MAX, 1).await.unwrap();
        }

        assert_eq!(record_failure(&pool, MAX, 1).await.unwrap(), None);
        assert_eq!(failures(&pool).await, 1);
    }

    #[tokio::test]
    async fn solo_existe_la_fila_con_id_1() {
        let (pool, _dir) = open_pool().await;

        let result = sqlx::query("INSERT INTO login_attempts (id) VALUES (2)")
            .execute(&pool)
            .await;

        assert!(result.is_err());
    }
}
