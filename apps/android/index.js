import { AppRegistry } from 'react-native';
import App from './App';
AppRegistry.registerComponent('MarketMonitor', () => App);
AppRegistry.registerHeadlessTask('MarketHomeRefresh', () => require('./src/homeWidget.native').refreshHomeWidget);
