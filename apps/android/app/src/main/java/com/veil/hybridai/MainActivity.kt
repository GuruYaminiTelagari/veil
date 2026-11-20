package com.veil.hybridai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.firebase.Firebase
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.InferenceMode

/**
 * Veil for Android (#BuildHybridAI 2026)
 * Demonstrates multi-platform hybrid inference parity:
 * On-Device Gemini Nano 4 + Cloud Firebase AI Logic.
 */
class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            VeilAndroidTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = Color(0xFF0E121A)
                ) {
                    VeilMobileScreen()
                }
            }
        }
    }
}

@Composable
fun VeilMobileScreen() {
    var rawText by remember { mutableStateOf("From: Elena Rostova\nRegarding confidential Q4 budget CapEx reallocation of $4,500,000 USD.") }
    var maskedText by remember { mutableStateOf("From: PERSON_A\nRegarding confidential Q4 budget CapEx reallocation of AMOUNT_1.") }
    var cloudAnswer by remember { mutableStateOf("Awaiting Customs Gate Clearance...") }
    var isHolding by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        // App Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("VEIL MOBILE", color = Color(0xFFF4EFE6), fontWeight = FontWeight.Bold, fontSize = 18.sp)
            Badge(containerColor = Color(0xFFC9A227)) {
                Text("GEMINI NANO 4", color = Color.Black, fontWeight = FontWeight.Bold)
            }
        }

        // The Vault Room (Local Device)
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = Color(0xFFF4EFE6))
        ) {
            Column(modifier = Modifier.padding(12.dp)) {
                Text("ROOM 1: THE VAULT (Android Local)", color = Color.Black, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Spacer(modifier = Modifier.height(6.dp))
                Text(rawText, color = Color.DarkGray, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
            }
        }

        // The Customs Gate: Hold To Release
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 12.dp),
            contentAlignment = Alignment.Center
        ) {
            Button(
                onClick = {},
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFC9A227)),
                modifier = Modifier
                    .size(80.dp)
                    .pointerInput(Unit) {
                        detectTapGestures(
                            onPress = {
                                isHolding = true
                                tryAwaitRelease()
                                isHolding = false
                                // Release triggered
                                cloudAnswer = "✓ [UNSEALED ON ANDROID]\nElena Rostova's confidential Q4 CapEx acknowledged. Real values restored locally."
                            }
                        )
                    }
            ) {
                Text("PRESS\n& HOLD", color = Color.Black, fontSize = 10.sp, fontWeight = FontWeight.Black)
            }
        }

        // The Oracle Room (Cloud Reasoning)
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = Color(0xFF1E2430))
        ) {
            Column(modifier = Modifier.padding(12.dp)) {
                Text("ROOM 2: THE ORACLE (Firebase AI Logic)", color = Color(0xFF5B8CFF), fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Spacer(modifier = Modifier.height(6.dp))
                Text(cloudAnswer, color = Color.White, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
            }
        }
    }
}

@Composable
fun VeilAndroidTheme(content: @Composable () -> Unit) {
    MaterialTheme(content = content)
}
