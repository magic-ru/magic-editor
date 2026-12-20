//! RLE-строки мира: `токен:повторы;токен;...`.
//!
//! Повтор 1 не пишется, после каждого звена стоит `;`. Токен - любая строка без `:` и `;`
//! (тип клетки, имя тайла `Имя_кадр_сдвиг`, яркость `0.30`).

use crate::error::{Error, Result};

/// Разворачивает строку в `expected` токенов в порядке записи.
pub fn decode(field: &'static str, text: &str, expected: usize) -> Result<Vec<String>> {
    let mut cells = Vec::with_capacity(expected);
    for chunk in text.split(';').filter(|chunk| !chunk.is_empty()) {
        let (token, count) = match chunk.rsplit_once(':') {
            Some((token, count)) => {
                if token.contains(':') {
                    return Err(Error::format(field, format!("лишнее `:` в звене `{chunk}`")));
                }
                let count = count
                    .parse::<usize>()
                    .ok()
                    .filter(|&n| n > 0)
                    .ok_or_else(|| Error::format(field, format!("неверный повтор в звене `{chunk}`")))?;
                (token, count)
            }
            None => (chunk, 1),
        };
        if cells.len() + count > expected {
            return Err(Error::format(field, format!("больше {expected} ячеек")));
        }
        cells.extend(std::iter::repeat_n(token, count).map(str::to_owned));
    }
    if cells.len() != expected {
        return Err(Error::format(field, format!("ожидалось {expected} ячеек, получено {}", cells.len())));
    }
    Ok(cells)
}

/// Сворачивает токены в строку, побайтово совпадающую с серверной записью.
pub fn encode<S: AsRef<str>>(cells: &[S]) -> String {
    let mut out = String::new();
    let mut runs = cells.chunk_by(|a, b| a.as_ref() == b.as_ref());
    for run in &mut runs {
        out.push_str(run[0].as_ref());
        if run.len() > 1 {
            out.push(':');
            out.push_str(&run.len().to_string());
        }
        out.push(';');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_runs_and_singles() {
        assert_eq!(decode("t", "a:3;b;a:2;", 6).unwrap(), ["a", "a", "a", "b", "a", "a"]);
    }

    #[test]
    fn encodes_like_the_server() {
        assert_eq!(encode(&["a", "a", "a", "b", "a", "a"]), "a:3;b;a:2;");
        assert_eq!(encode::<&str>(&[]), "");
    }

    #[test]
    fn keeps_negative_and_fractional_tokens() {
        let text = "-0.10:2;-0.05;0.00:35;";
        assert_eq!(encode(&decode("t", text, 38).unwrap()), text);
    }

    #[test]
    fn rejects_wrong_length_and_bad_counts() {
        assert!(decode("t", "a:3;", 4).is_err());
        assert!(decode("t", "a:5;", 4).is_err());
        assert!(decode("t", "a:0;", 1).is_err());
        assert!(decode("t", "a:x;", 1).is_err());
    }

    #[test]
    fn rejects_token_with_colon() {
        assert!(decode("t", "a:3:4;", 4).is_err());
    }
}
