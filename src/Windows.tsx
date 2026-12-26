import { useState } from 'react';

import { blocks, weekday, calendar, mini, precise, type Row } from './market';
export default function Windows({ r }: { r: Row }) {
  const [fee, setFee] = useState('5');
  const grid = blocks(r);
  const ranked = grid
    .flat()
    .filter((b) => b.price)
    .sort((a, b) => a.price - b.price);
  const [first, last] = [ranked[0], ranked.at(-1)];
  const ask = r.latest?.min;
  function span(hour: number) {
    return String(hour).padStart(2, '0') + ':00';
  }
  return (
    <>
      <p>
        Median unit buyouts in three-hour windows, Eastern time. Each needs at
        least two measured hours. A dash means too little data.
      </p>
      <div className="hours">
        <span>ET</span>
        {r.cells.map((b) => (
          <b
            key={b.day}
            title={calendar(b.day)}
            className={weekday(b.day) === 'Tue' ? 'tue' : ''}
          >
            {weekday(b.day)}
          </b>
        ))}
        {grid[0]?.map(({ start }, i) => (
          <div key={start}>
            <b>{span(start)}</b>
            {grid.map((group) => {
              const b = group[i]!;
              return (
                <span
                  key={b.day}
                  title={
                    calendar(b.day) +
                    ' · ' +
                    span(start) +
                    '–' +
                    span(start + 3) +
                    ' · ' +
                    precise(b.price) +
                    ' · ' +
                    b.n +
                    ' hours'
                  }
                  style={{ background: b.color }}
                >
                  {mini(b.price)}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {first && last && first.price < last.price ? (
        <p>
          Lowest on{' '}
          <b className="green">
            {weekday(first.day)} {span(first.start)}–{span(first.start + 3)}
          </b>{' '}
          at {precise(first.price)}. Highest on{' '}
          <b className="red">
            {weekday(last.day)} {span(last.start)}–{span(last.start + 3)}
          </b>{' '}
          at {precise(last.price)}.
        </p>
      ) : (
        <p>No distinct low and high windows measured.</p>
      )}
      {ask && (
        <>
          <h3>Break-even price</h3>
          <p>
            <label>
              Auction cut{' '}
              <input
                type="number"
                min="0"
                max="99"
                value={fee}
                onChange={(e) => setFee(e.target.value)}
              />{' '}
              %
            </label>
          </p>
          <p>
            {fee !== '' && +fee >= 0 && +fee < 100 ? (
              <>
                Buying at the last observed {precise(ask)} would require at
                least{' '}
                <strong>
                  {precise(Math.ceil((ask * 100) / (100 - Number(fee))))}
                </strong>{' '}
                per unit to cover the cut. Excludes lost deposits.
              </>
            ) : (
              'Enter a percentage from 0 to 99.'
            )}
          </p>
        </>
      )}
    </>
  );
}
