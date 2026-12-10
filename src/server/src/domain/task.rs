const TEXT_MAX: usize = 500;

/// Texto válido de una tarea: con los saltos de línea normalizados, sin blancos en los extremos,
/// no vacío y de 500 caracteres como máximo.
#[derive(Debug, PartialEq, Eq)]
pub struct TaskText(String);

impl TaskText {
    /// Normaliza (`\r\n` y `\r` pasan a `\n`; se quitan los blancos Unicode de los extremos) y
    /// después valida. El largo cuenta puntos de código.
    pub fn parse(raw: &str) -> Result<Self, TaskTextError> {
        let normalized = raw.replace("\r\n", "\n").replace('\r', "\n");
        let text = normalized.trim();

        if text.is_empty() {
            return Err(TaskTextError::Required);
        }
        if text.chars().count() > TEXT_MAX {
            return Err(TaskTextError::TooLong);
        }

        Ok(Self(text.to_string()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// Por qué un texto no sirve como tarea.
#[derive(Debug, PartialEq, Eq)]
pub enum TaskTextError {
    Required,
    TooLong,
}

/// Una tarea guardada.
#[derive(Debug, PartialEq, Eq)]
pub struct Task {
    pub id: i64,
    pub text: String,
    /// Instante de creación en ISO 8601 UTC, tal como lo guarda la base.
    pub created_at: String,
    /// Instante de inicio en ISO 8601 UTC, tal como lo guarda la base, o `None` si no se inició.
    pub started_at: Option<String>,
    /// Instante de fin en ISO 8601 UTC, tal como lo guarda la base, o `None` si no se completó.
    pub completed_at: Option<String>,
    /// Instante de eliminación en ISO 8601 UTC, tal como lo guarda la base, o `None` si no está
    /// eliminada.
    pub deleted_at: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parsed(raw: &str) -> String {
        TaskText::parse(raw).unwrap().as_str().to_string()
    }

    #[test]
    fn el_texto_vacio_o_solo_de_blancos_es_obligatorio() {
        for raw in ["", " ", "\t\n", "\r\n", "\r", "\u{a0}\u{3000}\u{2003}"] {
            assert_eq!(
                TaskText::parse(raw),
                Err(TaskTextError::Required),
                "{raw:?}"
            );
        }
    }

    #[test]
    fn acepta_500_caracteres_y_rechaza_501() {
        assert!(TaskText::parse(&"a".repeat(500)).is_ok());
        assert_eq!(
            TaskText::parse(&"a".repeat(501)),
            Err(TaskTextError::TooLong)
        );
    }

    #[test]
    fn el_largo_cuenta_puntos_de_codigo_y_no_bytes() {
        assert!(TaskText::parse(&"😀".repeat(500)).is_ok());
        assert_eq!(
            TaskText::parse(&"😀".repeat(501)),
            Err(TaskTextError::TooLong)
        );
    }

    #[test]
    fn los_blancos_de_los_extremos_no_cuentan_para_el_largo() {
        let raw = format!("{}{}\n\t{}", " ".repeat(20), "a".repeat(500), "\u{3000}");

        assert_eq!(parsed(&raw), "a".repeat(500));
    }

    #[test]
    fn los_blancos_interiores_si_cuentan_para_el_largo() {
        let raw = format!("a{}b", " ".repeat(499));

        assert_eq!(TaskText::parse(&raw), Err(TaskTextError::TooLong));
    }

    #[test]
    fn los_saltos_de_linea_pasan_a_lf() {
        assert_eq!(parsed("uno\r\ndos\rtres\ncuatro"), "uno\ndos\ntres\ncuatro");
        assert_eq!(parsed("a\r\n\r\nb"), "a\n\nb");
    }

    #[test]
    fn los_blancos_interiores_se_conservan() {
        assert_eq!(parsed("  uno   dos\t\ttres  "), "uno   dos\t\ttres");
    }

    #[test]
    fn para_cada_caracter_de_unicode_vale_si_y_solo_si_no_es_blanco() {
        for c in (0..=char::MAX as u32).filter_map(char::from_u32) {
            let result = TaskText::parse(&c.to_string());

            assert_eq!(result.is_ok(), !c.is_whitespace(), "U+{:04X}", c as u32);
        }
    }

    #[test]
    fn normalizar_dos_veces_da_lo_mismo_que_una() {
        let samples = [
            "tarea",
            "  tarea  ",
            "a\r\nb\rc\nd",
            "\r\n\r\nhola\r\n",
            "\u{a0}hola\u{3000}",
            "😀 \r\n 😀",
            "a\r\r\nb",
            "  \t uno\t\r dos \n ",
        ];

        for raw in samples {
            let once = parsed(raw);

            assert_eq!(parsed(&once), once, "{raw:?}");
        }
    }
}
