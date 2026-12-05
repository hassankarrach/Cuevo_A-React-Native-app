import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { configureClientMetadata } from './src/api/client';
import 'expo-router/entry';

const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'unknown';
const androidModel = Platform.OS === 'android' && 'Model' in Platform.constants ? Platform.constants.Model : undefined;
const deviceModel = platform === 'ios' ? Constants.platform?.ios?.model : androidModel;
configureClientMetadata(platform, deviceModel, Constants.expoConfig?.version);
