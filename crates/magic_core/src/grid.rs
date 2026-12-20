//! Сетка комнаты 37x37 и порядок, в котором сервер записывает её ячейки.
//!
//! В записи (`map`, `tiles`, ...) строки идут змейкой: чётные слева направо, нечётные справа налево.
//! В памяти сетки хранятся построчно: индекс ячейки `y * SIZE + x`.

pub const SIZE: usize = 37;
pub const CELLS: usize = SIZE * SIZE;

/// Координаты ячейки по её номеру в записи.
pub fn snake_position(k: usize) -> (usize, usize) {
    let y = k / SIZE;
    let x = if y % 2 == 1 { SIZE - 1 - k % SIZE } else { k % SIZE };
    (x, y)
}

/// Номер ячейки в записи по координатам (обратное к `snake_position`).
pub fn snake_index(x: usize, y: usize) -> usize {
    y * SIZE + if y % 2 == 1 { SIZE - 1 - x } else { x }
}

/// Из порядка записи в построчный.
pub fn from_snake<T: Clone>(snake: &[T]) -> Vec<T> {
    let mut rows = snake.to_vec();
    for (k, value) in snake.iter().enumerate() {
        let (x, y) = snake_position(k);
        rows[y * SIZE + x] = value.clone();
    }
    rows
}

/// Из построчного порядка в порядок записи.
pub fn to_snake<T: Clone>(rows: &[T]) -> Vec<T> {
    (0..CELLS)
        .map(|k| {
            let (x, y) = snake_position(k);
            rows[y * SIZE + x].clone()
        })
        .collect()
}

/// Проходима ли ячейка с таким типом (типы из `Data::Schema::Room`).
pub fn is_walkable(kind: u8) -> bool {
    matches!(kind, 2..=5)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn row_ends_turn_around() {
        assert_eq!(snake_position(0), (0, 0));
        assert_eq!(snake_position(36), (36, 0));
        assert_eq!(snake_position(37), (36, 1));
        assert_eq!(snake_position(73), (0, 1));
        assert_eq!(snake_position(74), (0, 2));
    }

    #[test]
    fn index_inverts_position() {
        for k in 0..CELLS {
            let (x, y) = snake_position(k);
            assert_eq!(snake_index(x, y), k);
        }
    }

    #[test]
    fn conversions_roundtrip() {
        let snake: Vec<usize> = (0..CELLS).collect();
        let rows = from_snake(&snake);
        assert_eq!(rows[SIZE + 36], SIZE);
        assert_eq!(to_snake(&rows), snake);
    }
}
