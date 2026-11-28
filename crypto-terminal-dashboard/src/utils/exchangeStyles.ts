export const exchangeStyles = {
    binance: {
        color: '#B89600', // darker shade, still Binance yellow
        bg: 'rgba(252, 213, 53, 0.1)',
        border: 'rgba(252,213,53,0.5)'
    },
    okx: {
        color: '#5FAF1A', // darker shade of #9AED2C
        bg: 'rgba(154, 237, 44, 0.1)',
        border: 'rgba(154, 237, 44, 0.4)'
    },
    bybit: {
        color: '#6B5C66',
        bg: 'rgba(246, 214, 222, 0.4)',
        border: 'rgba(231, 184, 196, 0.8)'
    },
    default: {
        color: '#666',
        bg: 'rgba(0,0,0,0.05)',
        border: 'rgba(0,0,0,0.1)'
    }
};

type ExchangeName = keyof typeof exchangeStyles;

export const getExchangeStyle = (name: string) =>
    exchangeStyles[name as ExchangeName] || exchangeStyles.default;

